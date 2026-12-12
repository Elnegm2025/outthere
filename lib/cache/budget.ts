import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { Oriane } from "../oriane/client";

let active = false;
let starts: number[] = [];

function limit(value: string | undefined, fallback: number) {
  const number = Number(value ?? fallback);
  return Number.isSafeInteger(number) && number > 0 && number < 3000 ? number : 0;
}

export function authorizedLive(request: Request) {
  const token = process.env.ORIANE_LIVE_ACCESS_TOKEN?.trim();
  const ledger = process.env.ORIANE_LIVE_LEDGER;
  if (!token || token.length < 24 || !ledger?.startsWith("/") || !process.env.ORIANE_API_KEY
    || process.env.ORIANE_SINGLE_PROCESS_LIVE !== "1" || process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) return;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return;

  const now = Date.now();
  starts = starts.filter((at) => now - at < 60_000);
  const requestLimit = limit(process.env.ORIANE_REQUEST_CREDITS, 320);
  const sessionLimit = limit(process.env.ORIANE_SESSION_CREDITS, 1000);
  if (active || starts.length >= 4 || !requestLimit || !sessionLimit) return;
  const sessionId = createHash("sha256").update(token).digest("hex");

  function reserve(credits: number) {
    // Require an existing persistent file; a missing or corrupt ledger never allows spend.
    const entries = readFileSync(ledger!, "utf8").split("\n").filter(Boolean);
    let spent = 0;
    for (const line of entries) {
      const entry = JSON.parse(line) as { sessionId: string; credits: number };
      if (!/^[a-f0-9]{64}$/.test(entry.sessionId) || !Number.isSafeInteger(entry.credits) || entry.credits < 1) {
        throw new Error("Invalid Oriane credit ledger.");
      }
      if (entry.sessionId === sessionId) spent += entry.credits;
    }
    if (spent + credits > sessionLimit) throw new Error("Oriane session credit cap would be exceeded.");
    appendFileSync(ledger!, JSON.stringify({ sessionId, credits }) + "\n", { flag: "a", flush: true });
  }

  const client = new Oriane(requestLimit, reserve, AbortSignal.any([request.signal, AbortSignal.timeout(65_000)]));
  active = true;
  starts.push(now);
  return { client, release: () => { active = false; } };
}
