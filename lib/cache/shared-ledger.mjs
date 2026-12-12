import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { positiveLimit } from "../oriane/spending.mjs";

const cap = `
local function sharedCeiling(ledger, requested)
  local value = redis.call('HGET', ledger, 'ceiling')
  local stored = tonumber(value)
  if value and (not stored or stored < 1 or stored ~= math.floor(stored)) then return nil end
  if not stored or requested < stored then
    redis.call('HSET', ledger, 'ceiling', requested)
    return requested
  end
  return stored
end
`;

const acquire = cap + `
local ledger, active, ip = KEYS[1], KEYS[2], KEYS[3]
local id, now = ARGV[1], tonumber(ARGV[2])
local total = tonumber(redis.call('HGET', ledger, 'total'))
if not total or total < 0 or total ~= math.floor(total) then return 'unavailable' end
local ceiling = sharedCeiling(ledger, tonumber(ARGV[3]))
if not ceiling then return 'unavailable' end
if total >= ceiling then return 'credit_ceiling' end
local rate = tonumber(ARGV[4])
if rate > 0 then
  redis.call('ZREMRANGEBYSCORE', ip, '-inf', now - 60000)
  if redis.call('ZCARD', ip) >= rate then return 'rate_limit' end
end
redis.call('ZREMRANGEBYSCORE', active, '-inf', now)
if redis.call('ZCARD', active) >= tonumber(ARGV[5]) then return 'concurrency_limit' end
if rate > 0 then
  redis.call('ZADD', ip, now, id)
  redis.call('EXPIRE', ip, 61)
end
redis.call('ZADD', active, now + 90000, id)
return 'ok'
`;

const reserve = cap + `
local ledger, active = KEYS[1], KEYS[2]
local expiry = tonumber(redis.call('ZSCORE', active, ARGV[1]))
if not expiry or expiry <= tonumber(ARGV[2]) then return 'concurrency_limit' end
local total = tonumber(redis.call('HGET', ledger, 'total'))
if not total or total < 0 or total ~= math.floor(total) then return 'unavailable' end
local credits = tonumber(ARGV[4])
local ceiling = sharedCeiling(ledger, tonumber(ARGV[5]))
if not ceiling then return 'unavailable' end
if total + credits > ceiling then return 'credit_ceiling' end
local reservation = 'reservation:' .. ARGV[3]
if redis.call('HEXISTS', ledger, reservation) == 1 then return 'unavailable' end
redis.call('HSET', ledger, 'total', total + credits, reservation, credits)
return 'ok'
`;

const settle = `
local ledger, reservation = KEYS[1], 'reservation:' .. ARGV[1]
local total = tonumber(redis.call('HGET', ledger, 'total'))
local held = tonumber(redis.call('HGET', ledger, reservation))
local used = tonumber(ARGV[2])
if not total or not held or used < 0 or used > held or total < held then return 0 end
redis.call('HSET', ledger, 'total', total - held + used)
redis.call('HDEL', ledger, reservation)
return 1
`;

/** @typedef {"credit_ceiling" | "request_limit" | "rate_limit" | "concurrency_limit" | "unavailable"} LiveLimit */

export class LiveUnavailable extends Error {
  /** @param {LiveLimit} reason */
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

/** @typedef {{ read: <T>(key: string) => Promise<T | undefined>, write: <T>(key: string, data: T, aliases?: string[]) => Promise<void> }} SharedCache */

const digest = (/** @type {string} */ text) => createHash("sha256").update(text).digest("hex");

/** @param {string | undefined} value @param {number} fallback @param {number} max */
function bounded(value, fallback, max) {
  const limit = value === undefined || value === "" ? fallback : positiveLimit(value);
  return limit <= max ? limit : 0;
}

/** @param {(reason: LiveLimit) => void} onLimit */
export function sharedStore(onLimit) {
  if (process.env.ORIANE_LIVE_ENABLED !== "true") return;
  const ceiling = positiveLimit(process.env.ORIANE_CREDIT_CEILING);
  const perIp = bounded(process.env.ORIANE_IP_REQUESTS_PER_MINUTE, 3, 60);
  const concurrency = bounded(process.env.ORIANE_GLOBAL_CONCURRENCY, 1, 4);
  const prefix = process.env.ORIANE_REDIS_PREFIX || "outthere:oriane:v1";
  const url = URL.parse(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "");
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!ceiling || !perIp || !concurrency || !token || !/^[\w:-]{1,80}$/.test(prefix)
    || !url || url.protocol !== "https:" || !url.hostname.endsWith(".upstash.io") || url.pathname !== "/"
    || url.username || url.password || url.search || url.hash || url.port) {
    onLimit("unavailable");
    return;
  }

  const ledger = `{${prefix}}:ledger`;
  const active = `{${prefix}}:active`;
  const cacheKey = (/** @type {string} */ key) => `{${prefix}}:cache:${digest(key)}`;
  const redis = async (/** @type {(string | number)[]} */ ...args) => {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(args.map(String)),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) throw new Error("Shared store could not be reached.");
      const data = await response.json();
      if (!data || data.error || !("result" in data)) throw new Error("Invalid shared store response.");
      return data.result;
    } catch {
      onLimit("unavailable");
      throw new LiveUnavailable("unavailable");
    }
  };
  const requireOk = (/** @type {unknown} */ result) => {
    if (result === "ok") return;
    const reason = result === "credit_ceiling" || result === "rate_limit" || result === "concurrency_limit" ? result : "unavailable";
    onLimit(reason);
    throw new LiveUnavailable(reason);
  };
  /** @type {SharedCache} */
  const cache = {
    async read(key) {
      let result = await redis("GET", cacheKey(key));
      if (typeof result === "string" && result.startsWith(`{${prefix}}:cache:`)) result = await redis("GET", result);
      if (result === null) return undefined;
      try {
        if (typeof result === "string") return JSON.parse(result);
      } catch {
        // Do not pay again against a corrupt cache entry.
      }
      onLimit("unavailable");
      throw new LiveUnavailable("unavailable");
    },
    async write(key, value, aliases = []) {
      const keys = [cacheKey(key), ...aliases.map(cacheKey)];
      const script = "redis.call('SET', KEYS[1], ARGV[1]); for i = 2, #KEYS do redis.call('SET', KEYS[i], KEYS[1]); end; return 'OK'";
      const result = aliases.length ? await redis("EVAL", script, keys.length, ...keys, JSON.stringify(value))
        : await redis("SET", keys[0], JSON.stringify(value));
      if (result !== "OK") {
        onLimit("unavailable");
        throw new LiveUnavailable("unavailable");
      }
    },
  };
  return {
    cache,
    async acquire(/** @type {Request | undefined} */ request) {
      const ip = process.env.VERCEL ? request?.headers.get("x-vercel-forwarded-for")?.trim().toLowerCase() : "127.0.0.1";
      if (!ip || !isIP(ip) || request?.signal.aborted) {
        onLimit("unavailable");
        throw new LiveUnavailable("unavailable");
      }
      const id = randomUUID();
      const ipKey = `{${prefix}}:ip:${digest(ip)}`;
      requireOk(await redis("EVAL", acquire, 3, ledger, active, ipKey, id, Date.now(), ceiling, process.env.VERCEL ? perIp : 0, concurrency));
      return {
        async reserve(/** @type {number} */ credits) {
          const reservation = randomUUID();
          requireOk(await redis("EVAL", reserve, 2, ledger, active, id, Date.now(), reservation, credits, ceiling));
          return {
            async settle(/** @type {number} */ used) {
              if (await redis("EVAL", settle, 1, ledger, reservation, used) !== 1) {
                onLimit("unavailable");
                throw new LiveUnavailable("unavailable");
              }
            },
          };
        },
        async release() {
          try { await redis("ZREM", active, id); } catch { /* Lease expires. */ }
        },
      };
    },
  };
}
