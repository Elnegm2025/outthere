import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { Oriane } from "../oriane/client";
import { spendingEnabled } from "../oriane/spending.mjs";

let active = false;
let starts: number[] = [];

function limit(value: string | undefined, fallback: number) {
  const number = Number(value?.trim() || fallback);
  return Number.isSafeInteger(number) && number > 0 && number < 3000 ? number : 0;
}

export function authorizedLive(request: Request) {
  const token = process.env.ORIANE_LIVE_ACCESS_TOKEN?.trim();
  if (!spendingEnabled() || !token || token.length < 24 || !process.env.ORIANE_API_KEY
    || process.env.ORIANE_SINGLE_PROCESS_LIVE !== "1") return;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return;

  const now = Date.now();
  starts = starts.filter((at) => now - at < 60_000);
  const requestLimit = limit(process.env.ORIANE_REQUEST_CREDITS, 320);
  const sessionLimit = limit(process.env.ORIANE_SESSION_CREDITS, 1000);
  if (active || starts.length >= 4 || !requestLimit || !sessionLimit) return;
  const sessionId = createHash("sha256").update(token).digest("hex");

  const client = new Oriane(requestLimit, { id: sessionId, limit: sessionLimit }, AbortSignal.any([request.signal, AbortSignal.timeout(65_000)]));
  active = true;
  starts.push(now);
  return { client, release: () => { active = false; } };
}
