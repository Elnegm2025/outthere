import { afterEach, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authorizedLive, discoveryAccess } from "../cache/budget";
import { cachedSearch, sharedSource } from "../cache/oriane";
import seed from "../cache/seed.json";
import { Oriane } from "./client";
import type { Snapshot } from "./content";
import { reserveCredits } from "./spending.mjs";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());
afterEach(() => vi.restoreAllMocks());

const sessionId = "a".repeat(64);
const ledgerDirs: string[] = [];
afterEach(() => {
  for (const dir of ledgerDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function ledger(entries = "") {
  const dir = mkdtempSync(join(tmpdir(), "outthere-oriane-"));
  ledgerDirs.push(dir);
  const file = join(dir, "ledger.jsonl");
  writeFileSync(file, entries);
  vi.stubEnv("ORIANE_LIVE_LEDGER", file);
  return file;
}

function transport(balance = 200) {
  vi.stubEnv("ORIANE_API_KEY", "local-test-only");
  vi.stubEnv("ORIANE_LIVE_ENABLED", "true");
  vi.stubEnv("ORIANE_CREDIT_CEILING", "1000");
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("AWS_LAMBDA_FUNCTION_NAME", undefined);
  for (const key of ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) {
    vi.stubEnv(key, undefined);
  }
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path === "/rest/workspace") return Response.json({ metadata: { requestId: "mock-workspace" }, data: { id: "test-workspace" } });
    if (path === "/rest/wallet") return Response.json({ metadata: { requestId: "mock-wallet" }, data: { workspaceId: "test-workspace", allowanceBalance: balance, extraBalance: 0 } });
    if (path === "/rest/wallet/pricing") return Response.json({ metadata: { requestId: "mock-pricing" }, data: [
      { reason: "search_contents_full", unit: "row", credits: 48 },
      { reason: "search_contents_basic", unit: "row", credits: 2 },
    ] });
    if (path === "/rest/contents/search") return Response.json(seed[0], { status: 206 });
    throw new Error("Unexpected test request");
  });
}

it("fails closed when the live allowance or session cannot cover the whole call", async () => {
  const fetch = transport(47);
  const file = ledger();
  const request = () => new Oriane(300).search({ operator: "and" }, 1, "full");
  await expect(request()).rejects.toThrow("credit cap");
  expect(readFileSync(file, "utf8")).toBe("");
  expect(fetch.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0);

  fetch.mockRestore();
  const verified = transport();
  await expect(new Oriane(300, { id: sessionId, limit: 47 }).search({ operator: "and" }, 1, "full")).rejects.toThrow("session credit cap");
  expect(readFileSync(file, "utf8")).toBe("");
  expect(verified.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0);
});

it("checks current prices once and reserves a concurrent row search before posting", async () => {
  const fetch = transport(1000);
  const file = ledger();
  const client = new Oriane(240, { id: sessionId, limit: 1000 });
  const search = () => client.search({ operator: "and" }, 5, "full");
  const completed = await Promise.allSettled([search(), search()]);
  expect(completed[0]).toMatchObject({ status: "fulfilled", value: { metadata: seed[0].metadata } });
  expect(completed[1]).toMatchObject({ status: "rejected" });
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(readFileSync(file, "utf8")).toBe(JSON.stringify({ sessionId, credits: 240 }) + "\n");
  expect(fetch.mock.calls[3][1]?.method).toBe("POST");
});

it.each([
  ["ORIANE_LIVE_ENABLED", undefined],
  ["ORIANE_LIVE_ENABLED", "TRUE"],
  ["ORIANE_CREDIT_CEILING", undefined],
  ["ORIANE_CREDIT_CEILING", "0"],
  ["VERCEL", "1"],
  ["AWS_LAMBDA_FUNCTION_NAME", "test"],
] as const)("blocks both paid methods directly when %s is %s", async (name, value) => {
  const fetch = transport();
  ledger();
  const client = new Oriane(300);
  vi.stubEnv(name, value);
  await expect(client.search({ operator: "and" }, 1, "full")).rejects.toThrow("paid requests are disabled");
  await expect(client.textAsset("lamps")).rejects.toThrow("paid requests are disabled");
  expect(fetch).not.toHaveBeenCalled();
});

it("counts prior reservations against the lifetime ceiling even without a session", async () => {
  const fetch = transport();
  const previous = JSON.stringify({ sessionId, credits: 53 }) + "\n";
  const file = ledger(previous);
  vi.stubEnv("ORIANE_CREDIT_CEILING", "100");
  await expect(new Oriane(300).search({ operator: "and" }, 1, "full")).rejects.toThrow("lifetime credit ceiling");
  expect(readFileSync(file, "utf8")).toBe(previous);
  expect(fetch.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0);
});

it("uses the same ledger lock when the configured file is a symlink", () => {
  transport();
  const file = ledger();
  const alias = file + ".alias";
  symlinkSync(file, alias);
  writeFileSync(file + ".lock", "");
  vi.stubEnv("ORIANE_LIVE_LEDGER", alias);
  expect(() => reserveCredits(48)).toThrow(/EEXIST/);
  expect(readFileSync(file, "utf8")).toBe("");
});

it("uses the default request and session limits when their values are blank", () => {
  const fetch = transport();
  ledger();
  const token = "local-test-only-access-token";
  vi.stubEnv("ORIANE_LIVE_ACCESS_TOKEN", token);
  vi.stubEnv("ORIANE_SINGLE_PROCESS_LIVE", "1");
  vi.stubEnv("ORIANE_REQUEST_CREDITS", "");
  vi.stubEnv("ORIANE_SESSION_CREDITS", "");
  const live = authorizedLive(new Request("http://localhost/api/discover", {
    headers: { Authorization: `Bearer ${token}` },
  }));
  live?.release();
  expect(live).toBeDefined();
  expect(fetch).not.toHaveBeenCalled();
});

it("preserves both reservations when the old ledger lacks a trailing newline", () => {
  transport();
  const previous = JSON.stringify({ sessionId, credits: 52 });
  const file = ledger(previous);
  vi.stubEnv("ORIANE_CREDIT_CEILING", "100");
  reserveCredits(48);
  expect(readFileSync(file, "utf8")).toBe(previous + "\n" + JSON.stringify({ sessionId: "", credits: 48 }) + "\n");
  expect(() => reserveCredits(1)).toThrow("lifetime credit ceiling");
});

function publicTransport(total = 0, onReserve?: () => void) {
  const fetch = transport(10_000);
  const recorded = fetch.getMockImplementation()!;
  const leases = new Set<string>();
  const starts = new Map<string, number>();
  const held = new Map<string, number>();
  let pinnedCeiling = Infinity;
  const ceilingFor = (script: string, value: string) => {
    const requested = Number(value);
    if (!script.includes("redis.call('HSET', ledger, 'ceiling'")) return requested;
    pinnedCeiling = Math.min(pinnedCeiling, requested);
    return pinnedCeiling;
  };
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("KV_REST_API_URL", "https://test.upstash.io");
  vi.stubEnv("KV_REST_API_TOKEN", "test-ledger-token");
  vi.stubEnv("ORIANE_CREDIT_CEILING", "3000");
  vi.stubEnv("ORIANE_REQUEST_CREDITS", "300");
  vi.stubEnv("ORIANE_IP_REQUESTS_PER_MINUTE", "1");
  vi.stubEnv("ORIANE_GLOBAL_CONCURRENCY", "2");
  let allowResponse: () => void = () => {};
  let started: () => void = () => {};
  const responseGate = new Promise<void>((resolve) => { allowResponse = resolve; });
  const firstPost = new Promise<void>((resolve) => { started = resolve; });
  fetch.mockImplementation(async (input, init) => {
    if (new URL(String(input)).hostname !== "test.upstash.io") {
      if (init?.method === "POST") {
        expect(total).toBeLessThanOrEqual(3000);
        expect(held.size).toBeGreaterThan(0);
        started();
        await responseGate;
      }
      return recorded(input, init);
    }
    const [command, script, count, ...entries] = JSON.parse(String(init?.body)) as string[];
    const [, , ipOrLease, ...args] = entries;
    if (command === "ZREM") return Response.json({ result: Number(leases.delete(count)) });
    expect(command).toBe("EVAL");
    if (script.includes("ZCARD")) {
      const [lease, , ceiling, rate, concurrency] = args;
      if (total >= ceilingFor(script, ceiling)) return Response.json({ result: "credit_ceiling" });
      if (Number(rate) && (starts.get(ipOrLease) ?? 0) >= Number(rate)) return Response.json({ result: "rate_limit" });
      if (leases.size >= Number(concurrency)) return Response.json({ result: "concurrency_limit" });
      leases.add(lease);
      starts.set(ipOrLease, (starts.get(ipOrLease) ?? 0) + 1);
    } else if (script.includes("ZSCORE")) {
      const [, reservation, amount, ceiling] = args;
      expect(leases.has(ipOrLease)).toBe(true);
      if (total + Number(amount) > ceilingFor(script, ceiling)) return Response.json({ result: "credit_ceiling" });
      total += Number(amount);
      held.set(reservation, Number(amount));
      onReserve?.();
    } else {
      expect(script).toContain("total - held + used");
      const [, reservation, used] = entries;
      total -= held.get(reservation)! - Number(used);
      held.delete(reservation);
      return Response.json({ result: 1 });
    }
    return Response.json({ result: "ok" });
  });
  return { fetch, firstPost, allowResponse, total: () => total };
}

const publicRequest = (ip: string) => new Request("https://example.com/api/discover", { headers: { "x-vercel-forwarded-for": ip } });

it("does not let a direct serverless client spend with a caller-supplied reservation and no store", async () => {
  const fetch = transport();
  vi.stubEnv("VERCEL", "1");
  const fakeReservation = vi.fn(async () => ({ settle: async () => {} }));
  const client = Reflect.construct(Oriane, [48, undefined, undefined, fakeReservation]) as Oriane;
  await expect(client.search({ operator: "and" }, 1, "full")).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
  expect(fakeReservation).not.toHaveBeenCalled();
});

it("does not fall back to the file ledger for local requests when Redis is configured", async () => {
  const store = publicTransport(2999);
  vi.stubEnv("VERCEL", undefined);
  const file = ledger();
  const client = new Oriane(48);
  try {
    await expect(client.search({ operator: "and" }, 1, "full")).rejects.toThrow("credit_ceiling");
    expect(store.total()).toBe(2999);
    expect(readFileSync(file, "utf8")).toBe("");
  } finally {
    await client.release();
    store.allowResponse();
  }
});

it("counts seed requests against the same shared ceiling without touching the file ledger", async () => {
  const store = publicTransport(2999);
  vi.stubEnv("VERCEL", undefined);
  const file = ledger();
  vi.stubEnv("ORIANE_SEED_LEDGER", join(file, "..", "seed.jsonl"));
  const args = process.argv.slice(2);
  process.argv.splice(2, process.argv.length, "--spend", "bali-food");
  try {
    await expect(import("../../scripts/seed-oriane.mjs")).rejects.toThrow("credit_ceiling");
    expect(store.total()).toBe(2999);
    expect(readFileSync(file, "utf8")).toBe("");
    expect(store.fetch.mock.calls.some(([input]) => String(input).includes("/rest/contents/search"))).toBe(false);
  } finally {
    process.argv.splice(2, process.argv.length, ...args);
    store.allowResponse();
  }
});

it("persists successful seed results and reports a failed Redis settlement separately", async () => {
  const store = publicTransport();
  vi.stubEnv("VERCEL", undefined);
  const file = ledger();
  vi.stubEnv("ORIANE_SEED_LEDGER", join(file, "..", "seed.jsonl"));
  const row = seed[0].data.results[0];
  const receipt = { metadata: { ...seed[0].metadata, creditsConsumed: 2 }, data: { results: [row] } };
  const respond = store.fetch.getMockImplementation()!;
  const operations: string[] = [];
  let publicSearchActive = false;
  store.fetch.mockImplementation(async (input, init) => {
    const { hostname, pathname, searchParams } = new URL(String(input));
    if (hostname === "test.upstash.io") {
      const [command, script] = JSON.parse(String(init?.body)) as string[];
      if (command === "ZREM") {
        operations.push("release");
        publicSearchActive = true;
      }
      if (script.includes("ZCARD")) {
        operations.push("acquire");
        if (publicSearchActive) return Response.json({ result: "concurrency_limit" });
      }
      if (script.includes("total - held + used") && store.total() > 48) return new Response(null, { status: 503 });
    }
    if (pathname === "/rest/contents/search") {
      const projection = searchParams.get("projection");
      operations.push(projection!);
      return Response.json(projection === "full"
        ? { ...receipt, metadata: { ...receipt.metadata, creditsConsumed: 48 } } : receipt);
    }
    return respond(input, init);
  });
  const writeSeed = vi.fn();
  vi.doMock("node:fs", async (importOriginal) => {
    const fs = await importOriginal<typeof import("node:fs")>();
    return { ...fs, writeFileSync: writeSeed, readFileSync: (path: string | URL, encoding: BufferEncoding) =>
      path instanceof URL ? "[]" : fs.readFileSync(path, encoding) };
  });
  vi.resetModules();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const args = process.argv.slice(2);
  process.argv.splice(2, process.argv.length, "--spend", "bali-food");
  try {
    await expect(import("../../scripts/seed-oriane.mjs")).resolves.toBeDefined();
    expect(operations).toEqual(["acquire", "basic", "full", "release"]);
    expect(writeSeed).toHaveBeenCalledTimes(1);
    expect(JSON.parse(writeSeed.mock.calls[0][1])).toMatchObject([{ metadata: { requestId: receipt.metadata.requestId },
      data: { results: [{ id: row.id }] } }]);
    expect(store.total()).toBe(50);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("settlement"), receipt.metadata.requestId);
  } finally {
    process.argv.splice(2, process.argv.length, ...args);
    vi.doUnmock("node:fs");
    vi.resetModules();
  }
});

it("never contacts the Vercel ledger or Oriane when live is off or storage is missing", async () => {
  const { fetch } = publicTransport();
  vi.stubEnv("ORIANE_LIVE_ENABLED", undefined);
  expect(discoveryAccess(publicRequest("192.0.2.1")).enabled).toBe(false);
  vi.stubEnv("ORIANE_LIVE_ENABLED", "true");
  vi.stubEnv("KV_REST_API_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
  const access = discoveryAccess(publicRequest("192.0.2.1"));
  expect(access.enabled).toBe(false);
  expect(access.limit()).toBe("unavailable");
  expect(fetch).not.toHaveBeenCalled();
});

it("holds the lifetime cap against concurrent public requests and refunds only confirmed unused credits", async () => {
  const store = publicTransport(2700);
  const first = discoveryAccess(publicRequest("192.0.2.1"));
  const second = discoveryAccess(publicRequest("192.0.2.2"));
  const [one, two] = await Promise.all([first.getClient(), second.getClient()]);
  const successful = one.search({ operator: "and" }, 6, "full");
  await store.firstPost;
  expect(store.total()).toBe(2988);
  await expect(two.search({ operator: "and" }, 5, "full")).rejects.toThrow("credit_ceiling");
  expect(second.limit()).toBe("credit_ceiling");
  store.allowResponse();
  await expect(successful).resolves.toMatchObject({ metadata: seed[0].metadata });
  expect(store.total()).toBe(2940);
  await Promise.all([first.release(), second.release()]);
  expect(store.fetch.mock.calls.filter(([input]) => String(input).includes("/rest/contents/search"))).toHaveLength(1);
});

it("blocks a writer with an older, higher ceiling after another writer lowers the shared cap", async () => {
  const store = publicTransport(2940);
  const higher = discoveryAccess(publicRequest("192.0.2.1"));
  const client = await higher.getClient();
  vi.stubEnv("ORIANE_CREDIT_CEILING", "2980");
  const lower = discoveryAccess(publicRequest("192.0.2.2"));
  await lower.getClient();
  store.allowResponse();
  try {
    await expect(client.search({ operator: "and" }, 1, "full")).rejects.toThrow("credit_ceiling");
    expect(store.total()).toBe(2940);
  } finally {
    await Promise.all([higher.release(), lower.release()]);
  }
});

it("refunds a shared reservation when the deadline expires before a paid request is sent", async () => {
  const deadline = new AbortController();
  const store = publicTransport(2952, () => deadline.abort());
  const client = new Oriane(48, undefined, deadline.signal, publicRequest("192.0.2.1"));

  await expect(client.search({ operator: "and" }, 1, "full")).rejects.toMatchObject({ name: "AbortError" });
  expect(store.fetch.mock.calls.filter(([input]) => String(input).includes("/rest/contents/search"))).toHaveLength(0);
  expect(store.total()).toBe(2952);
  await client.release();
});

it("rate limits by IP separately from the global live concurrency limit", async () => {
  const { fetch } = publicTransport();
  vi.stubEnv("ORIANE_GLOBAL_CONCURRENCY", "1");
  const active = discoveryAccess(publicRequest("192.0.2.1"));
  await active.getClient();
  const repeat = discoveryAccess(publicRequest("192.0.2.1"));
  const other = discoveryAccess(publicRequest("192.0.2.2"));
  await expect(repeat.getClient()).rejects.toThrow("rate_limit");
  await expect(other.getClient()).rejects.toThrow("concurrency_limit");
  await active.release();
  const next = discoveryAccess(publicRequest("192.0.2.2"));
  await expect(next.getClient()).resolves.toBeInstanceOf(Oriane);
  await next.release();
  expect(fetch.mock.calls.every(([input]) => new URL(String(input)).hostname === "test.upstash.io")).toBe(true);
});

it("writes a recorded snapshot with cold-instance source aliases and reuses it without a paid lookup", async () => {
  const { fetch } = publicTransport();
  const storage = new Map<string, string>();
  fetch.mockImplementation(async (input, init) => {
    expect(new URL(String(input)).hostname).toBe("test.upstash.io");
    const [command, ...args] = JSON.parse(String(init?.body)) as string[];
    if (command === "GET") return Response.json({ result: storage.get(args[0]) ?? null });
    expect(command).toBe("EVAL");
    const [script, count, ...keysAndValue] = args;
    expect(script).toContain("KEYS[i]");
    const keys = keysAndValue.slice(0, Number(count));
    storage.set(keys[0], keysAndValue.at(-1)!);
    for (const key of keys.slice(1)) storage.set(key, keys[0]);
    return Response.json({ result: "OK" });
  });
  const first = discoveryAccess(publicRequest("192.0.2.1"));
  const snapshot = seed[4] as Snapshot;
  const key = "full:test:durable";
  const rows = await cachedSearch(key, () => Promise.resolve(snapshot), first.cache);
  expect(rows[0].provenance.mode).toBe("live");
  const second = discoveryAccess(publicRequest("192.0.2.2"));
  expect(await second.cache?.read<Snapshot>(key)).toEqual(snapshot);
  const cold = await sharedSource(second.cache, rows[0].row.id);
  expect(cold?.provenance).toEqual({ ...rows[0].provenance, mode: "cache" });
});
