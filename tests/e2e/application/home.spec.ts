import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

test("school previews identify bod before the router sets the page title", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("bod");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "bod");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /^https:\/\//);
});
