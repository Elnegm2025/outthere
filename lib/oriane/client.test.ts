import { afterEach, expect, it, vi } from "vitest";
import seed from "../cache/seed.json";
import { Oriane } from "./client";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());
afterEach(() => vi.restoreAllMocks());

function transport(balance = 200) {
  vi.stubEnv("ORIANE_API_KEY", "local-test-only");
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
  const reserve = vi.fn();
  const request = () => new Oriane(300, reserve).search({ operator: "and" }, 1, "full");
  await expect(request()).rejects.toThrow("credit cap");
  expect(reserve).not.toHaveBeenCalled();
  expect(fetch.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0);

  fetch.mockRestore();
  const verified = transport();
  const deny = vi.fn(() => { throw new Error("session limit"); });
  await expect(new Oriane(300, deny).search({ operator: "and" }, 1, "full")).rejects.toThrow("session limit");
  expect(deny).toHaveBeenCalledWith(48);
  expect(verified.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0);
});

it("checks current prices once and reserves a concurrent row search before posting", async () => {
  const fetch = transport(1000);
  const reserve = vi.fn();
  const client = new Oriane(240, reserve);
  const search = () => client.search({ operator: "and" }, 5, "full");
  const completed = await Promise.allSettled([search(), search()]);
  expect(completed[0]).toMatchObject({ status: "fulfilled", value: { metadata: seed[0].metadata } });
  expect(completed[1]).toMatchObject({ status: "rejected" });
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(reserve).toHaveBeenCalledExactlyOnceWith(240);
  expect(fetch.mock.calls[3][1]?.method).toBe("POST");
});
