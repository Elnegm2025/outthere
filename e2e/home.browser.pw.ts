import { expect, test } from "@playwright/test";

test("the OUTTHERE home page renders", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
  await expect(page).toHaveTitle(/\bOUTTHERE\b/i);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
});
