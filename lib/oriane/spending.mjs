import { appendFileSync, closeSync, constants, openSync, readFileSync, realpathSync, unlinkSync } from "node:fs";
import { isAbsolute } from "node:path";

const sessionPattern = /^[a-f0-9]{64}$/;

export function positiveLimit(value) {
  if (!value || !/^[1-9]\d*$/.test(value)) return 0;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : 0;
}

export function usesSharedLedger() {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
    || process.env.KV_REST_API_URL || process.env.KV_REST_API_TOKEN
    || process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_REDIS_REST_TOKEN);
}

export function spendingEnabled() {
  return process.env.ORIANE_LIVE_ENABLED === "true"
    && !usesSharedLedger()
    && positiveLimit(process.env.ORIANE_CREDIT_CEILING) > 0
    && isAbsolute(process.env.ORIANE_LIVE_LEDGER ?? "");
}

export function assertSpendingEnabled() {
  if (!spendingEnabled()) throw new Error("Oriane paid requests are disabled.");
}

export function reserveCredits(credits, sessionId = "", sessionLimit = Infinity) {
  assertSpendingEnabled();
  if (!Number.isSafeInteger(credits) || credits < 1 || (sessionId && !sessionPattern.test(sessionId))) {
    throw new Error("Invalid Oriane credit reservation.");
  }

  const ledger = realpathSync.native(process.env.ORIANE_LIVE_LEDGER);
  const lock = ledger + ".lock";
  const fd = openSync(lock, "wx", 0o600);
  try {
    let remaining = positiveLimit(process.env.ORIANE_CREDIT_CEILING);
    let sessionRemaining = sessionLimit;
    const entries = readFileSync(ledger, "utf8");
    for (const line of entries.split("\n").filter(Boolean)) {
      const entry = JSON.parse(line);
      if (typeof entry?.sessionId !== "string" || (entry.sessionId && !sessionPattern.test(entry.sessionId))
        || !Number.isSafeInteger(entry.credits) || entry.credits < 1) {
        throw new Error("Invalid Oriane credit ledger.");
      }
      remaining -= entry.credits;
      if (sessionId && entry.sessionId === sessionId) sessionRemaining -= entry.credits;
    }
    if (credits > remaining) throw new Error("Oriane lifetime credit ceiling would be exceeded.");
    if (credits > sessionRemaining) throw new Error("Oriane session credit cap would be exceeded.");
    const separator = entries && !entries.endsWith("\n") ? "\n" : "";
    appendFileSync(ledger, separator + JSON.stringify({ sessionId, credits }) + "\n", { flag: constants.O_WRONLY | constants.O_APPEND, flush: true });
  } finally {
    closeSync(fd);
    unlinkSync(lock);
  }
}
