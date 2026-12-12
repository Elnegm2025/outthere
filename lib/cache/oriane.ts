import type { SourceMode } from "../contracts";
import type { Snapshot, Source } from "../oriane/content";
import type { SharedCache } from "./serverless-ledger";
import seed from "./seed.json";

const maxEntries = 72;
const lifetime = 30 * 60_000;
const live = new Map<string, { snapshot: Snapshot; expires: number }>();
const pending = new Map<string, Promise<{ snapshot: Snapshot; mode: SourceMode }>>();

export function sources(snapshot: Snapshot, mode: SourceMode): Source[] {
  const { requestId, timestamp } = snapshot.metadata;
  if (!requestId || !Number.isFinite(timestamp)) return [];
  const retrievedAt = new Date(timestamp).toISOString();
  return snapshot.data.results.map((row) => ({ row, provenance: { provider: "oriane", mode, requestId, retrievedAt } }));
}

export function seededSources() {
  return (seed as Snapshot[]).flatMap((snapshot) => sources(snapshot, "cache"));
}

export async function cachedSearch(key: string, getLive: () => Promise<Snapshot>, shared?: SharedCache) {
  const cached = live.get(key);
  if (cached && cached.expires > Date.now()) return sources(cached.snapshot, "cache");
  const ongoing = pending.get(key);
  if (ongoing) {
    const { snapshot, mode } = await ongoing;
    return sources(snapshot, mode);
  }
  const request = (async () => {
    const recorded = await shared?.read<Snapshot>(key);
    if (recorded) return { snapshot: recorded, mode: "cache" as const };
    const snapshot = await getLive();
    if (shared) {
      try {
        const full = key.startsWith("full:");
        await shared.write(key, snapshot, snapshot.data.results.map(({ id }) => `source:${full ? "full" : "basic"}:${id}`));
      } catch { /* Keep the genuine response; access fails closed on further misses. */ }
    }
    return { snapshot, mode: "live" as const };
  })();
  pending.set(key, request);
  try {
    const { snapshot, mode } = await request;
    if (live.size >= maxEntries) live.delete(live.keys().next().value!);
    live.set(key, { snapshot, expires: Date.now() + lifetime });
    return sources(snapshot, mode);
  } finally {
    pending.delete(key);
  }
}

export async function sharedSource(shared: SharedCache | undefined, id: string) {
  const snapshot = await shared?.read<Snapshot>(`source:full:${id}`) ?? await shared?.read<Snapshot>(`source:basic:${id}`);
  return snapshot && sources(snapshot, "cache").find(({ row }) => row.id === id);
}

export function cachedSources() {
  const now = Date.now();
  return [...live.values()].flatMap(({ snapshot, expires }) => expires > now ? sources(snapshot, "cache") : []);
}
