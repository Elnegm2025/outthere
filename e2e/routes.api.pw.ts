import { expect, test, type APIResponse } from "@playwright/test";
import type { ApiResponse, IntentRequest } from "../lib/contracts";
import type { ZodType } from "zod";
import { discoverResponse, intentResponse, realityCheckResponse } from "./api-contracts";

async function checkResponse<T>(response: APIResponse, schema: ZodType<ApiResponse<T>>) {
  expect(response.headers()["content-type"]).toContain("application/json");
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    const failure = parsed.error.issues.map(({ path, code }) => `${path.join(".") || "(root)"}: ${code}`);
    throw new Error(`Invalid API contract: ${failure.join("; ")}`);
  }
  expect(parsed.data.ok).toBe(response.ok());
  return parsed.data;
}

test("POST /api/intent honors its JSON response contract", async ({ request }) => {
  const data: IntentRequest = { rawIntent: "Plan a Bali getaway with beaches and local food" };
  const response = await request.post("/api/intent", { data });
  const result = await checkResponse(response, intentResponse);
  if (result.ok) {
    expect(result.data.intent.rawIntent).toBe(data.rawIntent);
  } else {
    expect(response.status()).toBe(501);
    expect(result.error.code).toBe("not_implemented");
  }
});

test("POST /api/discover rejects incomplete input with a contract-shaped response", async ({ request }) => {
  const response = await request.post("/api/discover", { data: {} });
  expect(response.status()).toBe(400);
  const result = await checkResponse(response, discoverResponse);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe("invalid_request");
});

test("POST /api/reality-check rejects incomplete input with a contract-shaped response", async ({ request }) => {
  const response = await request.post("/api/reality-check", { data: {} });
  expect(response.status()).toBe(400);
  const result = await checkResponse(response, realityCheckResponse);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe("invalid_request");
});

test("POST /api/discover returns ranked, attributable cached content for an interpreted intent", async ({ request }) => {
  const intent = await checkResponse(await request.post("/api/intent", {
    data: { rawIntent: "I want a Japandi bedroom makeover" },
  }), intentResponse);
  if (!intent.ok) throw new Error(intent.error.message);

  const response = await request.post("/api/discover", {
    data: { intent: intent.data.intent, preferences: {} },
  });
  expect(response.status()).toBe(200);
  const result = await checkResponse(response, discoverResponse);
  if (!result.ok) throw new Error(result.error.message);
  const { content, ranking } = result.data;
  expect(content.length).toBeGreaterThan(0);
  expect(ranking.map(({ contentId }) => contentId).sort()).toEqual(content.map(({ id }) => id).sort());
  for (const item of content) {
    expect(item.provenance.mode).toBe("cache");
    expect(item.provenance.requestId).toMatch(/^req_/);
    expect(item.creator.handle).toBeTruthy();
  }
});
