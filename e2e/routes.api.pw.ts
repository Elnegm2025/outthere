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
  const result = await checkResponse(response, discoverResponse);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toMatch(/^(invalid_request|unauthorized|not_implemented)$/);
});

test("POST /api/reality-check rejects incomplete input with a contract-shaped response", async ({ request }) => {
  const response = await request.post("/api/reality-check", { data: {} });
  const result = await checkResponse(response, realityCheckResponse);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toMatch(/^(invalid_request|unauthorized|not_implemented)$/);
});
