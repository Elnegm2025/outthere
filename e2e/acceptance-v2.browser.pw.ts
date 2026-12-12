import { expect, test, type Page } from "@playwright/test";
import { discoverResponse, intentResponse } from "./api-contracts";

const prompts = {
  lisbon: "Plan four days in Lisbon with friends, focused on local food and live music, with a total budget of EUR 900.",
  ramen: "I want to learn how to make authentic Japanese ramen at home.",
  fullySpecified: "Plan a five-day Bali trip for two friends with a total budget of AED 4,000, focused on local food and nightlife at a relaxed pace.",
};

function responseFor(page: Page, path: string) {
  const pending = page.waitForResponse((response) =>
    new URL(response.url()).pathname === path && response.request().method() === "POST",
  );
  void pending.catch(() => {});
  return pending;
}

async function express(page: Page, input: { example: string } | { prompt: string }) {
  await page.goto("/");
  await page.getByRole("button", { name: "Skip for now" }).click();
  if ("example" in input) {
    await page.getByRole("button", { name: input.example }).click();
  } else {
    await page.getByRole("textbox", { name: "What would you like to discover?" }).fill(input.prompt);
  }
  const responsePromise = responseFor(page, "/api/intent");
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  const result = intentResponse.parse(await response.json());
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

async function verifyDiscovery(page: Page, responsePromise: ReturnType<typeof responseFor>) {
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  const result = discoverResponse.parse(await response.json());
  if (!result.ok) throw new Error(result.error.message);
  expect(result.data.content.length, "genuine discovery must return posts").toBeGreaterThan(0);
  const first = result.data.content.find(({ id }) => id === result.data.ranking[0]?.contentId);
  if (!first) throw new Error("No ranked post in the discovery response");
  expect(first.provenance).toMatchObject({
    provider: "oriane",
    mode: "cache",
    requestId: expect.stringMatching(/^req_/),
  });
  expect(Number.isFinite(Date.parse(first.provenance.retrievedAt))).toBe(true);

  const feed = page.getByRole("region", { name: "Discovery results" });
  await expect(feed.getByText("Cached", { exact: true })).toBeVisible();
  await expect(feed.getByText("@" + first.creator.handle, { exact: true })).toBeVisible();
  await expect(feed.getByRole("link", { name: "Open original" })).toHaveAttribute("href", first.originalUrl ?? /^https:\/\//);
  return { feed, data: result.data };
}

async function startDiscovery(page: Page, response = responseFor(page, "/api/discover")) {
  const start = page.getByRole("button", { name: "Start Discovery" });
  if (await Promise.race([start.waitFor().then(() => true), response.then(() => false)])) await start.click();
  return verifyDiscovery(page, response);
}

async function verifyOutcome(page: Page, type: string) {
  await page.getByRole("button", { name: "Outcome", exact: true }).click();
  const board = page.getByRole("region", { name: "Editable outcome board" });
  await expect(board.getByText(type, { exact: true })).toBeVisible();
  const evidence = board.locator("details").filter({ hasText: /^Supporting posts \([1-9]\d*\)/ }).first();
  await evidence.locator("summary").click();
  await expect(evidence.getByRole("link", { name: "Open original" }).first()).toHaveAttribute("href", /^https:\/\//);
  return board;
}

test.describe("Refinement brief §8: acceptance A–E", () => {
  test.fixme("A — Bali example asks for budget only once and yields a genuine itinerary", async ({ page }) => {
    await express(page, { example: "Bali escape" });
    await expect(page.getByRole("group", { name: /budget/i })).toHaveCount(1);
    await startDiscovery(page);
    const board = await verifyOutcome(page, "Itinerary");
    await expect(board.getByRole("heading", { name: /Day 1/ })).toBeVisible();
  });

  test("B — Japandi example yields a mood board backed by real videos", async ({ page }) => {
    await express(page, { example: "Japandi apartment redesign" });
    await expect(page.getByRole("radio", { name: "Whole apartment", exact: true })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "Japandi", exact: true })).toBeChecked();
    const { feed } = await startDiscovery(page);
    await feed.getByRole("button", { name: "Play original embed" }).click();
    await expect(feed.locator("iframe")).toHaveAttribute("src", /^https:\/\/(?:www\.tiktok\.com|www\.youtube(?:-nocookie)?\.com)\//);
    await verifyOutcome(page, "Mood board");
  });

  test.fixme("C — New Lisbon intention preserves known constraints and discovers relevant real posts", async ({ page }) => {
    const discovery = responseFor(page, "/api/discover");
    const { intent } = await express(page, { prompt: prompts.lisbon });
    expect(intent.constraints).toMatchObject({ destination: "Lisbon", durationDays: 4, companions: "friends" });
    expect(JSON.stringify(intent.constraints)).toMatch(/\b900\b/);
    expect(intent.clarifications.map(({ question }) => question).join(" ")).not.toMatch(/destination|where|duration|how long|budget|traveling with/i);
    const { data } = await startDiscovery(page, discovery);
    expect(data.plan.tasks.some(({ label, objective, queries }) => /\bLisbon\b/i.test([label, objective, ...queries.map(({ text }) => text)].join(" ")))).toBe(true);
    expect(data.content.some(({ captionExcerpt, transcriptExcerpt, ocrExcerpt }) =>
      /\bLisbon\b/i.test([captionExcerpt, transcriptExcerpt, ocrExcerpt].join(" ")),
    )).toBe(true);
    await verifyOutcome(page, "Itinerary");
  });

  test.fixme("D — Custom ramen intention adapts the questions and produces a learning journey", async ({ page }) => {
    const discovery = responseFor(page, "/api/discover");
    const { intent, preferenceSchema } = await express(page, { prompt: prompts.ramen });
    expect(intent.outcomeType).toBe("learning_journey");
    expect(intent.discoveryTasks.some(({ label, objective, queries }) =>
      /ramen/i.test([label, objective, ...queries.map(({ text }) => text)].join(" ")),
    )).toBe(true);
    expect([
      ...intent.clarifications.map(({ question }) => question),
      ...preferenceSchema.controls.map(({ label }) => label),
    ].join(" ")).toMatch(/cook|kitchen|skill level|experience|ingredients/i);
    const { data } = await startDiscovery(page, discovery);
    expect(data.content.some(({ captionExcerpt, transcriptExcerpt, ocrExcerpt }) =>
      /ramen/i.test([captionExcerpt, transcriptExcerpt, ocrExcerpt].join(" ")),
    )).toBe(true);
    await verifyOutcome(page, "Learning journey");
  });

  test.fixme("E — Fully specified Bali intention skips clarification and goes directly to discovery", async ({ page }) => {
    const discovery = responseFor(page, "/api/discover");
    const { intent } = await express(page, { prompt: prompts.fullySpecified });
    expect(intent.constraints).toMatchObject({ destination: "Bali", durationDays: 5 });
    expect(intent.clarifications).toEqual([]);
    await verifyDiscovery(page, discovery);
  });
});
