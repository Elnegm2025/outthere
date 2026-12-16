import { expect, test as base, type Page } from "@playwright/test";
import { discoverResponse } from "./api-contracts";

const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.route(/^https:\/\/www\.(tiktok\.com\/player|youtube-nocookie\.com\/embed|youtube\.com\/iframe_api)/,
      (route) => route.fulfill({ body: "" }));
    await use(errors);
    expect(errors, "browser console and uncaught errors").toEqual([]);
  }, { auto: true }],
});

async function expressIntent(page: Page, intent: string) {
  await page.goto("/");
  await page.getByRole("textbox", { name: "What do you want to plan?" }).fill(intent);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Project preferences" })).toBeVisible();
  const questions = page.getByRole("button", { name: "Review all questions" });
  if (await questions.isVisible()) await questions.click();
}

async function startDiscovery(page: Page) {
  const responsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/discover" && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Find ideas" }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  const result = discoverResponse.parse(await response.json());
  if (!result.ok) throw new Error(result.error.message);
  const { content, ranking } = result.data;
  expect(content.length).toBeGreaterThan(0);
  for (const item of content) {
    expect(item.provenance).toMatchObject({ provider: "oriane", mode: "cache", requestId: expect.stringMatching(/^req_/) });
  }
  await expect(page).toHaveURL(/\?project=[^&]+$/);
  const feed = page.getByRole("region", { name: "Discovery results" });
  const first = content.find(({ id }) => id === ranking[0]?.contentId);
  if (!first) throw new Error("No ranked post in the discovery response");
  const firstPost = feed.locator("article").first();
  await expect(firstPost.getByText("Cached", { exact: true })).toBeVisible();
  await expect(firstPost.locator("[data-platform]")).toHaveText(new RegExp("^" + first.platform + "$", "i"));
  await expect(firstPost.getByText("@" + first.creator.handle, { exact: true })).toBeVisible();
  await expect(firstPost.locator("time")).toHaveAttribute("datetime", first.publishedAt);
  await expect(firstPost.getByText(/^[\d.,]+[KMBT]? views$/)).toBeVisible();
  const original = firstPost.getByRole("link", { name: "Open original" });
  await expect(original).toHaveAttribute("href", /^https:\/\//);
  expect(await original.getAttribute("href")).toBe(first.originalUrl);
  return { feed, original };
}

async function openOutcome(page: Page, type: string) {
  await page.getByRole("button", { name: type === "Itinerary" ? "Itinerary" : type.includes("board") ? "Board" : "Plan", exact: true }).click();
  const board = page.getByRole("region", { name: "Editable outcome board" });
  await expect(board.getByText(type, { exact: true })).toBeVisible();
  return board;
}

test.describe("§18 cache-backed acceptance journeys", () => {
  test("Skip optional questions omits selected answers but keeps inferred preferences", async ({ page }) => {
    await expressIntent(page, "I want five days in Bali for local food and nightlife");
    await page.getByText("Solo", { exact: true }).click();
    const budget = page.getByRole("group", { name: "What budget range feels right?" });
    await budget.getByText("Budget-friendly", { exact: true }).click();
    await expect(page.getByRole("radio", { name: "Solo", exact: true })).toBeChecked();
    await expect(budget.getByRole("radio", { name: "Budget-friendly" })).toBeChecked();

    const secondIntentRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/intent") secondIntentRequests.push(request.url());
    });
    const discovery = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/discover");
    await page.getByRole("button", { name: "Skip optional questions" }).click();
    const { preferences, intent } = (await discovery).postDataJSON();
    expect(secondIntentRequests).toEqual([]);
    expect(preferences).toMatchObject({ destination: "Bali", durationDays: 5 });
    expect(preferences).not.toHaveProperty("companions");
    expect(preferences).not.toHaveProperty("budget");
    expect(intent.constraints).not.toHaveProperty("budget");
  });

  test("Skip optional questions keeps a previously saved blank", async ({ page }) => {
    await expressIntent(page, "I want five days in Bali for local food and nightlife");
    await page.getByRole("button", { name: /Trip length:/ }).click();
    const tripLength = page.getByLabel(/Trip length/);
    await expect(tripLength).toHaveValue("5");
    await tripLength.fill("");
    await startDiscovery(page);
    await page.reload();

    await page.getByRole("button", { name: "Edit preferences", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Refine" })).toBeVisible();
    const allInSheet = page.getByRole("button", { name: "Review all questions" });
    if (await allInSheet.isVisible()) await allInSheet.click();
    const knownLength = page.getByRole("button", { name: /Trip length:/ });
    if (await knownLength.isVisible()) await knownLength.click();
    await expect(tripLength).toHaveValue("");
    await tripLength.fill("7");
    const discovery = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/discover");
    await page.getByRole("button", { name: "Skip optional questions" }).click();
    const { preferences, intent } = (await discovery).postDataJSON();
    expect(preferences.durationDays).toBe("");
    expect(intent.constraints).not.toHaveProperty("durationDays");
  });

  test("Skip optional questions bypasses invalid optional values but still validates required fields", async ({ page }) => {
    await expressIntent(page, "I want five days in Bali for local food and nightlife");
    await page.getByRole("button", { name: /Trip length:/ }).click();
    const tripLength = page.getByLabel(/Trip length/);
    await page.getByRole("button", { name: /Destination:/ }).click();
    const destination = page.getByLabel(/Destination/);
    const skip = page.getByRole("button", { name: "Skip optional questions" });
    await tripLength.fill("99");
    await page.getByRole("button", { name: "Find ideas" }).click();
    await expect(tripLength).toBeFocused();

    await destination.fill("");
    await skip.click();
    await expect(destination).toBeFocused();

    await destination.fill("Bali");
    const discovery = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/discover");
    await skip.click();
    expect((await discovery).postDataJSON().preferences).toMatchObject({ destination: "Bali", durationDays: 5 });
  });

  test("Bali: inferred preferences, attributed discovery, reranking, Reality Check and a persistent itinerary edit", async ({ page }, info) => {
    await expressIntent(page, "I want five days in Bali for local food and nightlife");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My Bali Escape");
    await expect(page.getByText("I want five days in Bali for local food and nightlife", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Destination:/ }).click();
    await page.getByRole("button", { name: /Trip length:/ }).click();
    await expect(page.getByLabel(/Destination/)).toHaveValue("Bali");
    await expect(page.getByLabel(/Trip length/)).toHaveValue("5");
    const { feed, original } = await startDiscovery(page);
    const actions = feed.getByRole("group", { name: "Post actions" }).first();
    await actions.scrollIntoViewIfNeeded();
    const actionRects = await actions.getByRole("button").evaluateAll((buttons) => buttons.map((button) => {
      const { top, bottom } = button.getBoundingClientRect();
      return { top, bottom };
    }));
    expect(new Set(actionRects.map(({ top }) => top)).size).toBe(1);
    expect(actionRects[0].bottom).toBeLessThan((await page.locator(".nav-bar").boundingBox())!.y);
    const firstSource = await original.getAttribute("href");
    const plan = feed.getByRole("button", { name: "How discovery worked" });
    const sheet = page.getByRole("dialog", { name: "How discovery worked" });
    await plan.click();
    await expect(sheet.getByRole("list", { name: "Discovery stages" })).toBeVisible();
    await sheet.getByRole("button", { name: "Close" }).click();
    await feed.getByRole("button", { name: "View post" }).first().click();
    const detail = feed.locator(".post-detail");
    await expect(detail.getByRole("link", { name: "Open original" })).toHaveAttribute("href", firstSource!);
    await detail.getByRole("button", { name: "Next" }).click();
    await expect(detail.getByRole("link", { name: "Open original" })).not.toHaveAttribute("href", firstSource!);
    await detail.getByRole("button", { name: "Previous" }).click();
    await detail.getByRole("button", { name: "Ideas" }).click();
    await plan.click();
    await expect(sheet.getByRole("list", { name: "Discovery stages" })).toBeVisible();
    await sheet.press("Escape");
    await expect(original).toHaveAttribute("href", firstSource!);
    await expect(sheet).toBeHidden();
    await feed.getByRole("button", { name: "Less", exact: true }).first().click();
    await expect(original).not.toHaveAttribute("href", firstSource!);
    const revisedSource = await original.getAttribute("href");

    await page.reload();
    await expect(original).toHaveAttribute("href", revisedSource!);
    await feed.getByRole("button", { name: "Reality Check", exact: true }).first().click();
    const comparison = page.getByRole("dialog", { name: "Reality Check" });
    await expect(comparison.getByText("Compared", { exact: true })).toBeVisible();
    await expect(comparison.getByRole("link", { name: /View evidence source/ }).first()).toHaveAttribute("href", /^https:\/\//);
    await comparison.getByRole("button", { name: "Close Reality Check" }).click();

    const board = await openOutcome(page, "Itinerary");
    const section = board.locator(".outcome-section").first();
    const edit = "My evidence-backed Bali stop";
    await board.getByRole("button", { name: "Edit", exact: true }).click();
    await section.getByLabel("New item").fill(edit);
    await section.getByLabel("Supporting post (required)").selectOption({ index: 1 });
    await section.getByRole("button", { name: "Add stop", exact: true }).click();
    await board.locator('summary[aria-label="More outcome actions"]').click();
    await board.getByRole("button", { name: "Refresh outcome" }).click();
    await expect(page.getByText("Outcome refreshed.", { exact: true }).first()).toBeVisible();
    await page.reload();
    await openOutcome(page, "Itinerary");
    const editedItem = board.getByRole("article").filter({ has: page.getByRole("heading", { name: edit, exact: true }) });
    await expect(editedItem.getByText("Supporting posts (1)", { exact: true })).toBeVisible();
    await expect(editedItem.getByRole("link", { name: "Open original" })).toHaveAttribute("href", /^https:\/\//);
    await editedItem.screenshot({ path: info.outputPath("bali.jpg"), type: "jpeg", quality: 75 });
    if (info.project.name === "desktop") {
      await page.getByRole("button", { name: "Full layout" }).click();
      const days = board.getByRole("navigation", { name: "Itinerary sections" });
      const picker = (await days.boundingBox())!;
      const panel = (await page.locator(".artifact-pane").boundingBox())!;
      expect(picker.x + picker.width).toBeLessThanOrEqual(panel.x + panel.width);
      const lastDay = days.getByRole("link").last();
      const target = await lastDay.getAttribute("href");
      await lastDay.click();
      expect(new URL(page.url()).hash).toBe(target);
      expect(await page.locator(".artifact-pane").evaluate((pane) => pane.scrollLeft)).toBe(0);
    }
  });

  test("Japandi: design preferences and an evidence-backed mood board", async ({ page }, info) => {
    await expressIntent(page, "I want a Japandi bedroom makeover");
    const knownRoom = page.getByRole("button", { name: /Space to transform: Bedroom/ });
    await expect(knownRoom).toBeVisible();
    if (await knownRoom.isVisible()) await knownRoom.click();
    await expect(page.getByRole("radio", { name: "Bedroom", exact: true })).toBeChecked();
    await startDiscovery(page);
    const board = await openOutcome(page, "Mood board");
    await expect(board.getByRole("heading", { name: "Signature Aesthetic & Palette" })).toBeVisible();
    await expect(board.getByText(/^Supporting posts \(/).first()).toBeVisible();
    await board.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("japandi.jpg"), type: "jpeg", quality: 75 });
  });

  test("Date night: occasion preferences and an evidence-backed experience plan", async ({ page }, info) => {
    await expressIntent(page, "Plan a creative date night with dinner and an activity");
    const knownOccasion = page.getByRole("button", { name: /: Date night$/ });
    if (await knownOccasion.isVisible()) await knownOccasion.click();
    await expect(page.getByRole("radio", { name: "Date night", exact: true })).toBeChecked();
    await expect(page.getByRole("button", { name: /Energy & vibe:/ })).toBeVisible();
    await startDiscovery(page);
    const board = await openOutcome(page, "Experience plan");
    await expect(board.getByText(/^Supporting posts \(/).first()).toBeVisible();
    await board.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("date-night.jpg"), type: "jpeg", quality: 75 });
  });
});
