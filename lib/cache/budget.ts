import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { DiscoveryResult } from "../contracts";
import { Oriane } from "../oriane/client";
import { spendingEnabled, usesSharedLedger } from "../oriane/spending.mjs";
import { LiveUnavailable, sharedStore, type LiveLimit } from "./shared-ledger.mjs";

let active = false;
let starts: number[] = [];

const notices: Record<LiveLimit, string> = {
  credit_ceiling: "Live search has reached its credit limit.",
  request_limit: "This search reached its credit limit.",
  rate_limit: "Too many live searches from this connection. Try again in a minute.",
  concurrency_limit: "Live search is busy. Try again shortly.",
  unavailable: "Live search could not complete.",
};

export function discoveryAvailability(access: DiscoveryAccess, count: number): DiscoveryResult["liveAvailability"] {
  const reason = access.limit();
  if (!reason) return;
  return { reason, message: `${notices[reason]} ${count ? "Showing the relevant evidence available so far." : "No relevant cached posts are available for this request."}` };
}

function limit(value: string | undefined, fallback: number) {
  const number = Number(value?.trim() || fallback);
  return Number.isSafeInteger(number) && number > 0 && number < 3000 ? number : 0;
}

function access(request: Request) {
  const token = process.env.ORIANE_LIVE_ACCESS_TOKEN?.trim();
  if (!token || token.length < 24 || !process.env.ORIANE_API_KEY?.trim()) return;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return;

  const requestLimit = limit(process.env.ORIANE_REQUEST_CREDITS, 320);
  const sessionLimit = limit(process.env.ORIANE_SESSION_CREDITS, 1000);
  if (!requestLimit || !sessionLimit) return;
  const sessionId = createHash("sha256").update(token).digest("hex");
  return { requestLimit, session: { id: sessionId, limit: sessionLimit } };
}

export function discoveryAccess(request: Request) {
  let reason: LiveLimit | undefined;
  const onLimit = (limit: LiveLimit) => { reason ??= limit; };
  const store = usesSharedLedger() ? sharedStore(onLimit) : undefined;
  const local = authorizedLive(request);
  const localAccess = store && !process.env.VERCEL && process.env.ORIANE_SINGLE_PROCESS_LIVE === "1" ? access(request) : undefined;
  let sharedClient: Oriane | undefined;
  let client: Promise<Oriane> | undefined;
  return {
    enabled: Boolean(local || (store && (process.env.VERCEL || localAccess))),
    cache: store && (process.env.VERCEL || localAccess) ? store.cache : undefined,
    onLimit,
    limit: () => reason,
    async getClient() {
      if (local) return local.client;
      if (!store || reason || (!process.env.VERCEL && !localAccess)) throw new LiveUnavailable(reason ?? "unavailable");
      return client ??= (async () => {
        const requestLimit = localAccess?.requestLimit ?? limit(process.env.ORIANE_REQUEST_CREDITS, 212);
        if (!requestLimit || !process.env.ORIANE_API_KEY?.trim()) {
          onLimit("unavailable");
          throw new LiveUnavailable("unavailable");
        }
        sharedClient = new Oriane(requestLimit, undefined, AbortSignal.any([request.signal, AbortSignal.timeout(65_000)]), request, onLimit);
        await sharedClient.prepare();
        return sharedClient;
      })();
    },
    async release() {
      local?.release();
      await sharedClient?.release();
    },
  };
}

export type DiscoveryAccess = ReturnType<typeof discoveryAccess>;

export function authorizedLive(request: Request) {
  if (!spendingEnabled() || process.env.ORIANE_SINGLE_PROCESS_LIVE !== "1") return;
  const limits = access(request);
  const now = Date.now();
  starts = starts.filter((at) => now - at < 60_000);
  if (active || starts.length >= 4 || !limits) return;

  const client = new Oriane(limits.requestLimit, limits.session, AbortSignal.any([request.signal, AbortSignal.timeout(65_000)]));
  active = true;
  starts.push(now);
  return { client, release: () => { active = false; } };
}
