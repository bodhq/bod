import { expect, test } from "@playwright/test";

import { openControls } from "../support/controls";

test.use({ hasTouch: true });

for (const locale of ["cs", "en"]) {
  test(`multiple selection keeps its position at the limit (${locale})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript((lang) => localStorage.setItem("bod-login-language", lang), locale);
    await openControls(page);
    const picker = page.locator("fieldset:has(.ui-picker-options)");
    await expect(picker).toHaveAccessibleName(
      locale === "cs" ? "Výukové skupiny" : "Teaching groups",
    );
    await page.evaluate(() => document.fonts.ready);
    const all = picker.getByRole("checkbox").first();
    const row = picker.locator("li label").first();
    const review = picker.getByRole("button");
    const geometry = () =>
      picker.evaluate((el) => {
        const grid = el.querySelector("ul");
        if (!grid) throw new Error("Missing choices");
        const css = getComputedStyle(grid);
        return {
          gap: css.columnGap === css.rowGap,
          fits: el.scrollWidth <= el.clientWidth + 1,
          labels: [...el.querySelectorAll("label")].map((label) => {
            const input = label.querySelector("input");
            if (!input) throw new Error("Missing checkbox");
            const rect = label.getBoundingClientRect();
            return {
              y: rect.y - el.getBoundingClientRect().y,
              height: rect.height,
              x: input.getBoundingClientRect().x - rect.x,
            };
          }),
        };
      });
    for (const width of [320, 400, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const dark of [false, true]) {
        await page.evaluate((dark) => {
          document.documentElement.dataset.corners = "round";
          document.documentElement.classList.toggle("dark", dark);
        }, dark);
        await expect(review).toBeDisabled();
        const initial = await geometry();
        expect(initial.gap && initial.fits).toBe(true);
        const bulk = initial.labels[0];
        if (!bulk) throw new Error("Missing bulk action");
        for (const label of initial.labels) {
          expect(label.height).toBeGreaterThanOrEqual(44);
          expect(label.x).toBeCloseTo(bulk.x);
        }
        await row.tap();
        await expect(all).toHaveJSProperty("indeterminate", true);
        await expect(review).toBeEnabled();
        await all.press("Space");
        await expect(all).toBeChecked();
        await expect(all).toBeFocused();
        await expect(picker.getByRole("status")).toContainText(/4.*4/);
        expect(await geometry()).toEqual(initial);
        await all.press("Space");
        await expect(all).not.toBeChecked();
        expect(await geometry()).toEqual(initial);
      }
    }
  });
}
