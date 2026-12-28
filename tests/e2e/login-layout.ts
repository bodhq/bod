import type { Page } from "@playwright/test";

// geometrii ovladace merime az po prechodu ze zastupneho formulare
export async function openLoginForMeasurement(page: Page) {
  await page.route("**/api/v1/auth/methods", (route) =>
    route.fulfill({ json: { origin: "https://school.invalid", school: false, email: false } }),
  );
  await page.goto("/login");
  await page.getByText("Jiné přihlášené zařízení").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.locator(".login-panel").evaluate(async (panel) => {
    await new Promise(requestAnimationFrame);
    await Promise.allSettled(panel.getAnimations().map((animation) => animation.finished));
  });
}
