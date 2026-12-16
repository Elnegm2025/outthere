import { expect, test } from "@playwright/test";

test("the OUTTHERE home page renders", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
  await expect(page).toHaveTitle(/\bOUTTHERE\b/i);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
  const framed = (page.viewportSize()?.width ?? 0) >= 900;
  await expect(page.locator(".device-island")).toHaveCSS("position", framed ? "absolute" : "static");
  await expect(page.locator(".device-status")).toHaveCSS("display", framed ? "flex" : "none");
  expect(await page.locator(".studio-stage").evaluate((stage) => ({
    bottom: stage.getBoundingClientRect().bottom, viewport: innerHeight, scrollHeight: document.scrollingElement?.scrollHeight,
  }))).toEqual({ bottom: page.viewportSize()?.height, viewport: page.viewportSize()?.height, scrollHeight: page.viewportSize()?.height });
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page.getByRole("button", { name: "Pause example prompts" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("full-bleed reel keeps its muted player mounted and reveals it only during confirmed playback", async ({ page }) => {
  await page.route(/^https:\/\/(www\.)?(youtube-nocookie\.com|tiktok\.com)\/(embed|player)\//,
    (route) => route.fulfill({ contentType: "text/html", body: `<script>
      const send = (type, value) => parent.postMessage({"x-tiktok-player":true,type,value}, "*");
      window.addEventListener("message", (event) => {
        if (event.data.type === "play") setTimeout(() => send("onStateChange", 1), 250);
        if (event.data.type === "pause") send("onStateChange", 2);
      });
      send("onPlayerReady");
    </script>` }));
  await page.route("https://www.youtube.com/iframe_api", (route) => route.fulfill({ body: "" }));
  await page.goto("/");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("textbox", { name: /What would you like to/ }).fill("I want five days in Bali for local food and nightlife");
  await page.getByRole("button", { name: "Explore" }).click();
  await page.getByRole("button", { name: "Start Discovery" }).click();
  const feed = page.getByRole("region", { name: "Discovery results" });
  const reel = feed.getByLabel("Posts; use arrow keys to change post");
  const active = reel.locator('[data-reel-active="true"]');
  const iframe = active.locator("iframe");
  await expect(iframe).toHaveAttribute("src", /force_muted=1/);
  await expect(iframe).toHaveAttribute("data-playing", "true");
  const position = feed.getByRole("status", { name: "Post position" });
  await expect(position).toHaveText(/^1\//);
  await expect(reel.locator("iframe").nth(1)).toBeAttached();
  const bounds = await reel.evaluate((element) => {
    const media = element.getBoundingClientRect();
    const screen = element.closest(".phone-screen")!.getBoundingClientRect();
    const tab = element.closest(".phone-screen")!.querySelector(".nav-bar")!.getBoundingClientRect();
    const bottom = element.closest(".phone-screen")!.querySelector(".device-home")!.getBoundingClientRect();
    return { left: media.left === screen.left, right: media.right === screen.right,
      behindTab: tab.top < media.bottom, pinned: Math.abs((bottom.height ? bottom.top : screen.bottom) - tab.bottom) < 1 };
  });
  expect(bounds).toEqual({ left: true, right: true, behindTab: true, pinned: true });
  await iframe.evaluate((node) => { node.dataset.openedByTest = "yes"; });
  await reel.press("ArrowDown");
  await expect(position).toHaveText(/^2\//);
  await expect(reel.locator("iframe[data-opened-by-test]")).toHaveAttribute("data-playing", "false");
  await reel.press("ArrowUp");
  await expect(iframe).toHaveAttribute("data-opened-by-test", "yes");
  await page.getByRole("button", { name: "Outcome", exact: true }).click();
  await expect(feed).toBeHidden();
  await page.getByRole("button", { name: "Discovery", exact: true }).click();
  await expect(iframe).toHaveAttribute("data-opened-by-test", "yes");
});

test("discovery displays the live credit limit and actual operation statuses", async ({ page }) => {
  const timestamp = "2026-01-01T00:00:00Z";
  const message = "Live search has reached its credit limit. No relevant cached posts are available for this request.";
  await page.route("**/api/discover", (route) => route.fulfill({ json: {
    ok: true, data: {
      content: [], analyses: [], clusters: [], ranking: [], plan: { tasks: [] },
      liveAvailability: { reason: "credit_ceiling", message },
      stages: [
        { id: "understanding", status: "done", detail: "Intent understood." },
        { id: "discovering", status: "failed", detail: "No live search ran." },
        { id: "perspectives", status: "skipped", detail: "No comparison requested." },
      ].map((stage) => ({ ...stage, startedAt: timestamp, finishedAt: timestamp })),
    },
  } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("textbox", { name: /What would you like to/ }).fill("I want a Japandi bedroom makeover");
  await page.getByRole("button", { name: "Explore" }).click();
  await page.getByRole("button", { name: "Start Discovery" }).click();

  await expect(page.getByRole("status").filter({ hasText: message })).toBeVisible();
  await page.getByText("See the discovery plan", { exact: true }).click();
  const stages = page.getByRole("list", { name: "Discovery stages" });
  await expect(stages.getByRole("listitem").filter({ hasText: "Understanding your vibe" })).toContainText("Done");
  await expect(stages.getByRole("listitem").filter({ hasText: "Discovering creator experiences" })).toContainText("Failed");
  await expect(stages.getByRole("listitem").filter({ hasText: "Finding different perspectives" })).toContainText("Skipped");
  await expect(page.getByText("Executed discovery plan", { exact: true })).toHaveCount(0);
});

test("starting discovery saves a reloadable project URL", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("textbox", { name: /What would you like to/ }).fill("I want a Japandi bedroom makeover");
  await page.getByRole("button", { name: "Explore" }).click();
  await page.getByRole("button", { name: "Start Discovery" }).click();
  await expect(page).toHaveURL(/\/\?project=[^&]+$/);

  const feed = page.getByRole("region", { name: "Discovery results" });
  await expect(feed.getByText("Cached", { exact: true })).toBeVisible();
  await expect(feed.getByRole("link", { name: "Open original" })).toHaveAttribute("href", /^https:\/\//);

  await page.reload();
  await expect(feed.getByText("Cached", { exact: true })).toBeVisible();
  await expect(feed.getByRole("link", { name: "Open original" })).toHaveAttribute("href", /^https:\/\//);
  await feed.getByRole("button", { name: "More post actions" }).click();
  await page.getByRole("dialog", { name: "Post & project" }).getByRole("link", { name: "New discovery" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("textbox", { name: /What would you like to/ })).toBeVisible();
});
