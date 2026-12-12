import { expect, test } from "@playwright/test";

test("the OUTTHERE home page renders", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
  await expect(page).toHaveTitle(/\bOUTTHERE\b/i);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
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
  await page.getByRole("link", { name: "New discovery" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("textbox", { name: /What would you like to/ })).toBeVisible();
});
