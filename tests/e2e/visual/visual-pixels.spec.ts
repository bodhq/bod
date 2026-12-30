import { expect, type Page, test } from "@playwright/test";

import { openControls } from "../support/controls";
import { capture, compare } from "../support/visual-capture";

const fixtures = {
  "": ".ui-form-grid",
  "/navigation": "[role=radiogroup]",
  "/records": ".ui-panel:last-child .ui-record-row button",
  "/surfaces": ".panel-header",
};

async function prepare(page: Page, path: string, selector: string, origin = "") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-09-07T08:30:00Z"));
  await openControls(page, path, origin);
  await page.locator(`.specimen-content ${selector}`).first().waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode()));
  });
}

for (const [route, selector] of Object.entries(fixtures)) {
  test(`visual pixels · ${route || "controls"}`, async ({ page, context }) => {
    test.setTimeout(90000);
    const path = route;
    await prepare(page, path, selector);
    const origin = process.env.BOD_UI_REFERENCE;
    const reference = origin ? await context.newPage() : undefined;
    if (origin && reference) {
      const url = new URL(origin);
      if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
        throw new Error("Use a local reference server");
      await prepare(reference, path, selector, url.origin);
    }
    for (const width of [320, 400, 1280]) {
      const size = { width, height: 900 };
      await page.setViewportSize(size);
      await reference?.setViewportSize(size);
      const samples = new Map<string, Buffer>();
      for (const theme of ["light", "dark", "light", "dark"]) {
        const image = await capture(page.locator(".specimen"), theme);
        const first = samples.get(theme);
        const label = `${path} ${width}px ${theme}`;
        if (first) await compare(page, first, image, `${label} restore`);
        else if (reference) {
          const baseline = await capture(reference.locator(".specimen"), theme);
          await compare(page, baseline, image, `${label} reference`);
          // samostatny vyrez rozlisi zmenu obsahu cele ukázky od zmeny prvku
          const sample = (target: Page) => target.locator(`.specimen-content ${selector}`).first();
          const current = sample(page);
          const previous = sample(reference);
          const text = await current.textContent();
          if (text !== (await previous.textContent())) {
            expect.soft(false, `${label} sample content changed`).toBe(true);
          } else {
            await compare(
              page,
              await capture(previous, theme),
              await capture(current, theme),
              `${label} sample ${selector}`,
            );
          }
        }
        samples.set(theme, image);
      }
      const dark = samples.get("dark");
      if (!dark) throw new Error("Missing dark sample");
      expect(samples.get("light")?.equals(dark), path).toBe(false);
    }
  });
}
