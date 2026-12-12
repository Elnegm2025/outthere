import type { SourceMode } from "../contracts";
import type { Snapshot, Source } from "../oriane/content";
import seed from "./seed.json";

const maxEntries = 72;
const lifetime = 30 * 60_000;
const live = new Map<string, { snapshot: Snapshot; expires: number }>();
const pending = new Map<string, Promise<Snapshot>>();

export function sources(snapshot: Snapshot, mode: SourceMode): Source[] {
  const { requestId, timestamp } = snapshot.metadata;
  if (!requestId || !Number.isFinite(timestamp)) return [];
  const retrievedAt = new Date(timestamp).toISOString();
  return snapshot.data.results.map((row) => ({ row, provenance: { provider: "oriane", mode, requestId, retrievedAt } }));
}

export function seededSources() {
  return (seed as Snapshot[]).flatMap((snapshot) => sources(snapshot, "cache"));
}

export async function cachedSearch(key: string, getLive: () => Promise<Snapshot>) {
  const cached = live.get(key);
  if (cached && cached.expires > Date.now()) return sources(cached.snapshot, "cache");
  const ongoing = pending.get(key);
  if (ongoing) return sources(await ongoing, "live");
  const request = getLive();
  pending.set(key, request);
  try {
    const snapshot = await request;
    if (live.size >= maxEntries) live.delete(live.keys().next().value!);
    live.set(key, { snapshot, expires: Date.now() + lifetime });
    return sources(snapshot, "live");
  } finally {
    pending.delete(key);
  }
}

export function cachedSources() {
  const now = Date.now();
  return [...live.values()].flatMap(({ snapshot, expires }) => expires > now ? sources(snapshot, "cache") : []);
}
