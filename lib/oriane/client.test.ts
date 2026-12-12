import { afterEach, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authorizedLive } from "../cache/budget";
import seed from "../cache/seed.json";
import { Oriane } from "./client";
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
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path === "/rest/workspace") return Response.json({ data: { id: "test-workspace" } });
    if (path === "/rest/wallet") return Response.json({ data: { workspaceId: "test-workspace", allowanceBalance: balance, extraBalance: 0 } });
    if (path === "/rest/wallet/pricing") return Response.json({ data: [{ reason: "search_contents_full", unit: "row", credits: 48 }] });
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
