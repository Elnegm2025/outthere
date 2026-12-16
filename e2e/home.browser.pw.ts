import { expect, test } from "@playwright/test";

test("the OUTTHERE home page renders", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
  await expect(page).toHaveTitle(/\bOUTTHERE\b/i);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
  const framed = (page.viewportSize()?.width ?? 0) >= 1024;
  await expect(page.locator(".device-status")).toHaveCSS("display", framed ? "flex" : "none");
  expect(await page.locator(".studio-stage").evaluate((stage) => ({
    bottom: stage.getBoundingClientRect().bottom, viewport: innerHeight, scrollHeight: document.scrollingElement?.scrollHeight,
  }))).toEqual({ bottom: page.viewportSize()?.height, viewport: page.viewportSize()?.height, scrollHeight: page.viewportSize()?.height });
  const lastExample = page.getByRole("button", { name: "Your weekend plans" });
  await expect(page.getByRole("button", { name: "Unforgettable night", exact: true })).toBeVisible();
  const grid = page.locator(".ideas-examples");
  await lastExample.scrollIntoViewIfNeeded();
  const nav = page.locator(".nav-bar");
  const exampleRect = (await lastExample.boundingBox())!;
  expect(exampleRect.width).toBeCloseTo((await grid.boundingBox())!.width, 0);
  expect(exampleRect.y + exampleRect.height).toBeLessThan((await nav.boundingBox())!.y);

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Date night", exact: true }).click();
  const goal = page.getByRole("textbox", { name: "What do you want to plan?" });
  await expect(goal).toHaveValue(/date night/);
  await expect(goal).toBeFocused();
  const layout = page.getByRole("group", { name: "Desktop layout" });
  if (framed) {
    await expect(layout.getByRole("button", { name: "iPhone" })).toHaveAttribute("aria-pressed", "true");
    await layout.getByRole("button", { name: "Full layout" }).click();
    await expect(page.locator(".device-status")).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
    expect((await lastExample.boundingBox())!.width).toBeCloseTo((await grid.boundingBox())!.width, 0);
    await expect(goal).toHaveValue(/date night/);
    await page.reload();
    await expect(layout.getByRole("button", { name: "Full layout" })).toHaveAttribute("aria-pressed", "true");
  } else await expect(layout).toBeHidden();
  expect(errors).toEqual([]);
});

test("starter videos hide optional player chrome, keep their poster and can be paused", async ({ page }) => {
  await page.route("https://social-catalog-static.oriane.xyz/**", (route) => route.fulfill({
    contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
  }));
  await page.route("https://www.tiktok.com/player/v1/**", (route) => route.fulfill({ contentType: "text/html", body: `<script>
    addEventListener("message", (event) => {
      if (event.data.type === "play") parent.postMessage({"x-tiktok-player":true,type:"onStateChange",value:1}, "*");
    });
    parent.postMessage({"x-tiktok-player":true,type:"onPlayerReady"}, "*");
  </script>` }));
  await page.goto("/");
  const starter = page.getByRole("button", { name: "Date night", exact: true });
  const preview = starter.locator(".video-preview");
  const player = preview.locator("iframe");
  await expect(player).toHaveAttribute("data-playing", "true");
  const params = new URL((await player.getAttribute("src"))!).searchParams;
  for (const field of ["autoplay", "force_muted", "loop"]) expect(params.get(field)).toBe("1");
  for (const field of ["controls", "closed_caption", "description", "music_info"]) expect(params.get(field)).toBe("0");
  await expect(preview.locator("img")).toBeAttached();
  await expect(preview).toHaveText("");
  await expect(starter.locator(".starter-credit")).toHaveText("@iamfiona2pt0 · TikTok");
  await page.getByRole("button", { name: "Pause previews" }).click();
  await expect(player).toHaveCount(0);
  await page.getByRole("button", { name: "Resume previews" }).click();
  await expect(player).toHaveAttribute("data-playing", "true");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(player).toHaveCount(0);
});

test("floating search focuses the goal and Glass tint persists across reloads", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/profile");
  const tint = page.getByRole("slider", { name: "Liquid Glass tint" });
  await tint.fill("100");
  await page.reload();
  await expect(tint).toHaveValue("100");
  await expect(page.locator(".studio-stage")).toHaveCSS("--glass-tint", "98%");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "What do you want to plan?" })).toBeFocused();
});

test("post detail preloads neighbors and retains its explicitly played muted player", async ({ page }) => {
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
  await page.getByRole("textbox", { name: /What do you want to plan/ }).fill("I want five days in Bali for local food and nightlife");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Project preferences" })).toBeVisible();
  const questions = page.getByRole("button", { name: "Review all questions" });
  if (await questions.isVisible()) await questions.click();
  await page.getByRole("button", { name: "Find ideas" }).click();
  const feed = page.getByRole("region", { name: "Discovery results" });
  await feed.getByRole("button", { name: "View post" }).first().click();
  const detail = feed.locator(".post-detail");
  const iframe = detail.locator(".detail-player:visible iframe");
  await expect(iframe).toHaveAttribute("src", /force_muted=1/);
  await expect(iframe).toHaveAttribute("data-playing", "false");
  await detail.getByRole("button", { name: "Play muted" }).click();
  await expect(iframe).toHaveAttribute("data-playing", "true");
  await expect(detail.getByRole("heading")).toHaveText(/^Post 1 of /);
  await expect(detail.locator("iframe").nth(1)).toBeAttached();
  await iframe.evaluate((node) => { node.dataset.openedByTest = "yes"; });
  await detail.getByRole("button", { name: "Next" }).click();
  await expect(detail.getByRole("heading")).toHaveText(/^Post 2 of /);
  await expect(detail.locator("iframe[data-opened-by-test]")).toHaveAttribute("data-playing", "false");
  await detail.getByRole("button", { name: "Previous" }).click();
  await expect(iframe).toHaveAttribute("data-opened-by-test", "yes");
  await page.getByRole("button", { name: "Itinerary", exact: true }).click();
  await expect(feed).toBeHidden();
  await page.getByRole("group", { name: "Project views" }).getByRole("button", { name: "Ideas" }).click();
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
  await page.getByRole("textbox", { name: /What do you want to plan/ }).fill("I want a Japandi bedroom makeover");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Project preferences" })).toBeVisible();
  const questions = page.getByRole("button", { name: "Review all questions" });
  if (await questions.isVisible()) await questions.click();
  await page.getByRole("button", { name: "Find ideas" }).click();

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
  await page.getByRole("textbox", { name: /What do you want to plan/ }).fill("I want a Japandi bedroom makeover");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Project preferences" })).toBeVisible();
  const questions = page.getByRole("button", { name: "Review all questions" });
  if (await questions.isVisible()) await questions.click();
  await page.getByRole("button", { name: "Find ideas" }).click();
  await expect(page).toHaveURL(/\/\?project=[^&]+$/);

  const feed = page.getByRole("region", { name: "Discovery results" });
  await expect(feed.getByText("Cached", { exact: true }).first()).toBeVisible();
  await expect(feed.getByRole("link", { name: "Open original" }).first()).toHaveAttribute("href", /^https:\/\//);

  await page.reload();
  await expect(feed.getByText("Cached", { exact: true }).first()).toBeVisible();
  await expect(feed.getByRole("link", { name: "Open original" }).first()).toHaveAttribute("href", /^https:\/\//);
  await page.getByRole("main").getByRole("link", { name: "Discover", exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("textbox", { name: /What do you want to plan/ })).toBeVisible();
});
