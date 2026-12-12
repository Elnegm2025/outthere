import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { sharedStore } from "../lib/cache/shared-ledger.mjs";
import { assertSpendingEnabled, reserveCredits, usesSharedLedger } from "../lib/oriane/spending.mjs";

const key = process.env.ORIANE_API_KEY?.trim();
if (!key || process.argv[2] !== "--spend") throw Error("Set ORIANE_API_KEY and pass --spend to authorize the documented seed.");
const useShared = usesSharedLedger();
const store = useShared ? sharedStore(() => {}) : undefined;
if (useShared && !store) throw Error("Oriane shared ledger is unavailable.");
if (!useShared) assertSpendingEnabled();
const ledger = resolve(process.env.ORIANE_SEED_LEDGER?.trim() || ".git/oriane-seed-ledger.jsonl");
const output = new URL("../lib/cache/seed.json", import.meta.url);
const rows = existsSync(output) ? JSON.parse(readFileSync(output, "utf8")) : [];
const log = (entry) => {
  appendFileSync(ledger, JSON.stringify(entry) + "\n", { flush: true });
  console.log(JSON.stringify(entry));
};
let reserved = 56; // Live contract verification documented in ORIANE_INTEGRATION.md.
if (!existsSync(ledger)) log({ baseline: 2152 });
for (const line of readFileSync(ledger, "utf8").split("\n").filter(Boolean)) {
  const entry = JSON.parse(line);
  reserved = entry.baseline ?? reserved + (entry.reserved ?? 0);
}
const lane = process.argv[3];
const groups = [
  ["bali-food", ["bali food", "bali restaurants", "where to eat in bali", "bali street food"]],
  ["bali-nightlife", ["bali nightlife", "beach clubs in bali", "bali beach clubs", "nightlife in bali"]],
  ["bali-bases", ["where to stay in bali", "bali travel tips", "bali travel mistakes"]],
  ["bali-canggu", ["canggu bali", "canggu nightlife", "canggu food"]],
  ["japandi-home", ["japandi apartment", "japandi interior", "japandi design", "japandi living room"]],
  ["japandi-budget", ["japandi on a budget", "japandi makeover", "japandi small apartment", "japandi bedroom"]],
  ["date-ideas", ["date night ideas", "creative date ideas", "budget date night", "at home date night"]],
  ["date-style", ["date night outfit", "date night outfits", "date night look", "first date outfits"]],
];
const selected = lane ? groups.filter(([name]) => name === lane) : groups;
if (!selected.length) throw Error("Unknown seed lane.");
let prices;
let balance;

async function request(path, body, charge, lease) {
  let reservation;
  let cost;
  if (body !== undefined) {
    if (!charge || (store && !lease)) throw Error("Cannot send a seed POST without reserving credits.");
    cost = prices.find((p) => p.reason === charge.reason && p.unit === charge.unit)?.credits * charge.quantity;
    if (!Number.isSafeInteger(cost) || cost < 1 || reserved + cost >= 3000 || cost > balance) {
      throw Error("Cannot reserve seed credits.");
    }
    if (lease) reservation = await lease.reserve(cost);
    else reserveCredits(cost);
    log({ lane: charge.lane, reason: charge.reason, reserved: cost });
    reserved += cost;
    balance -= cost;
  }
  const response = await fetch("https://connect.oriane.xyz" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
    redirect: "error",
  });
  const result = await response.json();
  log({ lane: charge?.lane, path, status: response.status, requestId: result.metadata?.requestId, creditsConsumed: result.metadata?.creditsConsumed });
  if (!response.ok || !result.metadata?.requestId) throw Error("Oriane rejected seed request.");
  if (reservation && Array.isArray(result.data?.results) && result.data.results.length <= charge.quantity
    && Number.isFinite(result.metadata.timestamp) && Number.isSafeInteger(result.metadata.creditsConsumed)
    && result.metadata.creditsConsumed >= 0 && result.metadata.creditsConsumed <= cost) {
    try {
      await reservation.settle(result.metadata.creditsConsumed);
    } catch {
      console.warn("Oriane credit settlement could not be confirmed for request", result.metadata.requestId);
    }
  }
  return result;
}

function publicRow(row) {
  const { id, platform, platformId, format, profileHandle, profileDisplayName, title, caption, thumbnailMediaUrl, publishedAt, viewsCount, locationName, media } = row;
  return {
    id, platform, platformId, format, profileHandle, profileDisplayName, title, caption, thumbnailMediaUrl, publishedAt, viewsCount, locationName,
    media: media.map(({ caption, frames, transcript, transcriptChunks, onScreenText }) => ({
      caption, frames, transcript, transcriptChunks, onScreenText,
    })),
  };
}

const workspace = await request("/rest/workspace?projection=basic");
const wallet = await request("/rest/wallet?projection=default");
const pricing = await request("/rest/wallet/pricing");
if (!workspace.data.id || wallet.data.workspaceId !== workspace.data.id || !Number.isSafeInteger(wallet.data.allowanceBalance)
  || !Number.isSafeInteger(wallet.data.extraBalance)) throw Error("Wallet verification failed.");
prices = pricing.data;
balance = wallet.data.allowanceBalance + wallet.data.extraBalance;
const included = new Set(rows.flatMap((record) => record.data.results.map((row) => row.id)));
async function seedLane(name, phrases, lease) {
  const basic = await request("/rest/contents/search?projection=basic&limit=20&sort=publishedAt:desc", {
    operator: "and",
    filters: {
      caption: { includesExactly: { values: phrases, operator: "or" } },
      format: { includes: ["video"] }, platform: { includes: ["youtube", "tiktok"] },
    },
  }, { lane: name, reason: "search_contents_basic", unit: "row", quantity: 20 }, lease);
  const creators = new Set();
  const candidates = basic.data.results
    .filter((row) => !included.has(row.id) && row.profileHandle && row.thumbnailMediaUrl && Number.isSafeInteger(row.viewsCount))
    .filter((row) => {
      const author = row.profileHandle.toLowerCase().replace(/^@/, "");
      const text = [row.title, row.caption].filter(Boolean).join(" ").replace(/#[\p{L}\p{N}_]+/gu, "").toLowerCase();
      if (creators.has(author) || !phrases.some((phrase) => text.includes(phrase))) return false;
      creators.add(author);
      return true;
    }).slice(0, 5);
  if (!candidates.length) return;

  const full = await request(`/rest/contents/search?projection=full&limit=${candidates.length}`, {
    operator: "and", filters: { id: { includes: candidates.map((row) => row.id) } },
  }, { lane: name, reason: "search_contents_full", unit: "row", quantity: candidates.length }, lease);
  const records = full.data.results.filter((row) => candidates.some((candidate) => candidate.id === row.id));
  records.forEach((row) => included.add(row.id));
  rows.push({ metadata: full.metadata, data: { results: records.map(publicRow) } });
  writeFileSync(output, JSON.stringify(rows, null, 2) + "\n");
}

for (const [name, phrases] of selected) {
  const lease = await store?.acquire(undefined);
  try {
    await seedLane(name, phrases, lease);
  } finally {
    await lease?.release();
  }
}
