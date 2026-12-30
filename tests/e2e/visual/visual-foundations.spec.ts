import { expect, test } from "@playwright/test";

import { openControls } from "../support/controls";
import { inspectSpacing } from "../support/visual-scan";

test("type, spacing and icon axes follow independent preferences", async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page);
  const grid = page.locator(".ui-form-grid").first();
  await grid.locator(".ui-search-control > svg").first().waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    if (!document.fonts.check('16px "Plus Jakarta Sans"')) throw new Error("Missing brand font");
  });
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const failures = await grid.evaluate((form) => {
      const root = document.documentElement;
      const title = document.querySelector("h1");
      const section = document.querySelector(".panel-header h2");
      const field = form.querySelector(".ui-field");
      const search = form.querySelector(".ui-search-control > svg");
      const input = form.querySelector('input[type="search"]');
      const label = field?.querySelector("label");
      if (!title || !section || !field || !search || !input || !label)
        throw new Error("Missing foundation sample");
      const icon = document.querySelector(".specimen-identity svg.lucide[width='18']");
      if (!icon) throw new Error("Missing toolbar glyph");
      const original = label.textContent;
      const sample = document.createElement("div");
      sample.className = "ui-stack";
      sample.dataset.spacing = "label";
      form.after(sample);
      const failures: string[] = [];
      const px = Number.parseFloat;
      const text = document.createElement("span");

      label.append(text);
      for (const copy of [
        "Přihlašovací jméno vyučujícího s dlouhým příjmením",
        "Username of the teacher responsible for the selected group",
      ]) {
        text.textContent = copy;
        for (const theme of ["light", "dark"]) {
          root.classList.toggle("dark", theme === "dark");
          for (const font of ["brand", "system"]) {
            for (const [density, gap] of [
              ["compact", 4],
              ["standard", 6],
              ["relaxed", 8],
            ] as const) {
              let previous = 0;
              for (const textSize of ["sm", "md", "lg"]) {
                Object.assign(root.dataset, { theme, font, density, textSize });
                const check = (ok: boolean, name: string) => {
                  if (!ok) failures.push([theme, font, density, textSize, name].join(" "));
                };
                const rem = px(getComputedStyle(root).fontSize);
                const heading = getComputedStyle(title);
                const headingSize = px(heading.fontSize);
                const sub = getComputedStyle(section);
                check(headingSize > previous && headingSize > px(sub.fontSize), "hierarchy");
                previous = headingSize;
                check(
                  Math.abs(px(heading.lineHeight) - headingSize * 1.25) < 0.02,
                  "title leading",
                );
                check(Math.abs(px(sub.lineHeight) - rem * 1.25 * 1.35) < 0.02, "section leading");
                check(
                  getComputedStyle(document.body).fontFamily.includes("Jakarta") ===
                    (font === "brand"),
                  "family",
                );
                check(px(getComputedStyle(sample).rowGap) === gap, "stack spacing");
                check(px(getComputedStyle(field).rowGap) === gap, "label gap");
                check(px(getComputedStyle(form).rowGap) === gap * 2 + 4, "content gap");
                const glyph = search.getBoundingClientRect();
                const box = input.getBoundingClientRect();
                check(
                  Math.abs(icon.getBoundingClientRect().width - rem * 1.125) < 0.02,
                  "toolbar glyph",
                );
                check(Math.abs(glyph.width - rem * 1.125) < 0.02, "icon scale");
                check(
                  Math.abs(glyph.top + glyph.height / 2 - box.top - box.height / 2) < 0.51,
                  "icon center",
                );
                check(box.height >= 44 && root.scrollWidth <= innerWidth, "width or target");
              }
            }
          }
        }
      }
      sample.remove();
      text.remove();
      if (label.textContent !== original) failures.push("label");
      return failures;
    });
    expect(failures, `viewport ${width}`).toEqual([]);
  }
});

test("menu corners share an axis and interrupted motion leaves no open layer", async ({ page }) => {
  await openControls(page);
  const trigger = page.locator(".ui-form-grid button.ui-control").first();
  await trigger.waitFor();
  const menu = page.locator(".ui-select-popup").first();
  for (const [corners, reduction] of [
    ["soft", "none"],
    ["round", "app"],
    ["subtle", "system"],
  ] as const) {
    await page.emulateMedia({ reducedMotion: reduction === "system" ? "reduce" : "no-preference" });
    await page.evaluate(
      ({ corners, reduction }) => {
        const root = document.documentElement;
        Object.assign(root.dataset, { corners, reduceMotion: String(reduction === "app") });
      },
      { corners, reduction },
    );
    await trigger.click();
    await expect(menu).toBeVisible();
    const metrics = await menu.evaluate((el) => {
      const css = getComputedStyle(el);
      const item = el.querySelector(".ui-select-option");
      if (!item) throw new Error("Missing menu option");
      const option = getComputedStyle(item);
      const list = item.closest(".ui-selection-list");
      if (!list) throw new Error("Missing option list");
      const icon = el.querySelector(".ui-search-control > svg");
      if (!icon) throw new Error("Missing menu search icon");
      return {
        labelInset: parseFloat(option.paddingInlineStart),
        iconInset: parseFloat(getComputedStyle(icon).insetInlineStart),
        outside: parseFloat(css.borderTopLeftRadius),
        inside: parseFloat(option.borderTopLeftRadius),
        inset: parseFloat(css.paddingLeft) + parseFloat(css.borderLeftWidth),
        time: css.transitionDuration,
        curve: css.transitionTimingFunction,
      };
    });
    expect((await inspectSpacing(page)).issues).toEqual([]);
    expect(metrics.labelInset).toBeCloseTo(metrics.iconInset);
    expect(metrics.outside).toBe(metrics.inside + metrics.inset);
    if (reduction === "none") {
      expect(metrics.time).toContain("0.22s");
      expect(metrics.curve).toContain("cubic-bezier");
    } else expect(metrics.time).toBe("0s");
    await page.keyboard.press("ArrowDown");
    const search = menu.getByRole("combobox");
    const option = menu.locator(".ui-select-option[data-highlighted]");
    await expect(search).toBeFocused();
    await expect(search).toHaveAttribute("aria-activedescendant", /.+/);
    await expect(option).toHaveAttribute(
      "id",
      (await search.getAttribute("aria-activedescendant")) ?? "",
    );
    await expect(search).toHaveCSS("outline-color", "rgba(0, 0, 0, 0)");
    await expect(option).not.toHaveCSS("outline-color", "rgba(0, 0, 0, 0)");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});

test("data marks follow corners and keep short labels intact at double type", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page, "/records");
  const row = page.locator(".visual-bar-row").first();
  await row.waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [corners, fontSize, markRadius, trackRadius] of [
      ["soft", "100%", "3px", "12px"],
      ["round", "200%", "4px", "44px"],
      ["subtle", "100%", "1px", "4px"],
    ] as const) {
      const metrics = await row.evaluate(
        (element, prefs) => {
          const root = document.documentElement;
          Object.assign(root.dataset, { corners: prefs.corners, density: "standard" });
          root.style.fontSize = prefs.fontSize;
          const mark = document.querySelector(".visual-dots > span");
          const label = element.querySelector("span");
          const track = element.querySelector(".visual-bar-track");
          if (!mark || !label || !track?.firstElementChild)
            throw new Error("Missing distribution sample");
          const range = document.createRange();
          range.selectNodeContents(label);
          return {
            radii: [mark, track, track.firstElementChild].map(
              (node) => getComputedStyle(node).borderTopLeftRadius,
            ),
            lines: range.getClientRects().length,
            overflow: element.scrollWidth > element.clientWidth + 1,
            stacked: track.getBoundingClientRect().top >= label.getBoundingClientRect().bottom,
          };
        },
        { corners, fontSize },
      );
      expect(metrics.radii).toEqual([markRadius, trackRadius, trackRadius]);
      expect(metrics.lines).toBe(1);
      expect(metrics.overflow).toBe(false);
      if (width === 320) expect(metrics.stacked).toBe(fontSize === "200%");
    }
  }
});
