import { expect, type Locator, test } from "@playwright/test";

import { contrast } from "./contrast";

async function measure(control: Locator) {
  const style = await control.evaluate((element) => {
    const css = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return {
      height: rect.height,
      inset: css.paddingInlineEnd,
      radius: css.borderTopLeftRadius,
      font: css.fontSize,
      ink: css.color,
      background: css.backgroundColor,
      edge: css.borderTopColor,
      surface: [css.backgroundColor, css.borderTopColor, css.boxShadow],
    };
  });
  const rgb = (value: string) => value.match(/\d+/g)?.map(Number) ?? [];
  const background = rgb(style.background);
  return {
    ...style,
    textContrast: contrast(rgb(style.ink), background),
    edgeContrast: contrast(rgb(style.edge), background),
  };
}

for (const theme of ["light", "dark"] as const) {
  test(`fields share geometry and active surface in ${theme} mode`, async ({ page }) => {
    test.setTimeout(90000);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/app/dev/ui");
    const fields = page.locator(".ui-form-grid");
    const controls = [
      fields.locator('input.ui-control:not([type="search"])').first(),
      fields.locator('input[type="search"]').first(),
      fields.locator("button.ui-control:not(.ui-date-range-control)").first(),
      fields.locator(".ui-date-range-control").nth(0),
      fields.locator(".ui-date-range-control").nth(1),
    ] as const;
    await controls[0].waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, density, corners] of [
      [320, "compact", "round"],
      [400, "standard", "soft"],
      [1280, "relaxed", "subtle"],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(
        (settings) => {
          Object.assign(document.documentElement.dataset, settings);
          document.documentElement.classList.toggle("dark", settings.theme === "dark");
        },
        { theme, density, corners },
      );
      const base = await measure(controls[0]);
      expect(base.height).toBeGreaterThanOrEqual(44);
      let active: string[] | undefined;
      for (const control of controls) {
        const idle = await measure(control);
        expect(idle.height).toBe(base.height);
        expect(idle.inset).toBe(base.inset);
        expect(idle.radius).toBe(base.radius);
        expect(idle.font).toBe(base.font);
        expect(idle.textContrast).toBeGreaterThanOrEqual(4.5);
        expect(idle.edgeContrast).toBeGreaterThanOrEqual(3);
        await control.click();
        if (await control.evaluate((el) => el.tagName === "BUTTON")) {
          await expect(control).toHaveAttribute("aria-expanded", "true");
        }
        const current = await measure(control);
        expect(current.height).toBe(idle.height);
        expect(current.surface[2]).not.toBe("none");
        active ??= current.surface;
        expect(current.surface).toEqual(active);
        await page.keyboard.press("Escape");
        await page.mouse.move(0, 0);
      }
      await expect(fields.locator('input[type="range"]').first()).toHaveCSS(
        "min-height",
        `${base.height}px`,
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }

    await page.setViewportSize({ width: 320, height: 900 });
    await page.evaluate(() => {
      const root = document.documentElement;
      root.style.fontSize = "200%";
      Object.assign(root.dataset, { density: "standard", corners: "soft" });
    });
    await fields
      .locator("label")
      .first()
      .evaluate((label) => {
        const text = Array.from(label.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
        if (!text) throw new Error("Missing field label");
        text.textContent = "Přihlašovací jméno vyučujícího s dlouhým příjmením";
      });
    const slider = fields.locator('input[type="range"]').first();
    await slider.focus();
    await page.keyboard.press("End");
    await expect(slider).toHaveValue((await slider.getAttribute("max")) ?? "");
    const track = await slider.boundingBox();
    const scale = await fields.locator(".ui-slider-scale").first().boundingBox();
    expect(scale?.x).toBe(track?.x);
    expect(scale?.width).toBe(track?.width);
    await controls[0].focus();
    await page.keyboard.press("Tab");
    await expect(controls[1]).toBeFocused();
    expect(await controls[1].evaluate((el) => el.matches(":focus-visible"))).toBe(true);
    expect((await measure(controls[1])).height).toBeGreaterThanOrEqual(88);
    await page.keyboard.press("Shift+Tab");
    await expect(controls[0]).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });
}
