import { expect, test } from "@playwright/test";

import { openControls } from "../support/controls";

test("range picker keeps whole dates and a reachable action across type sizes", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page);
  const trigger = page.locator(".ui-date-range-control").last();
  await trigger.waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    for (const size of ["100%", "200%"]) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
        document.documentElement.dataset.corners = size === "100%" ? "soft" : "round";
      }, size);
      await trigger.click();
      const popup = page.locator(".ui-date-range-popup");
      await expect(popup).toBeVisible();
      const results = await popup.evaluate((el) => {
        const values = [
          ...el.querySelectorAll<HTMLElement>(".ui-calendar-navigation .ui-select-value"),
        ];
        const rows = (sel: string) =>
          new Set(
            [...el.querySelectorAll<HTMLElement>(sel)].map(
              (node) => node.getBoundingClientRect().top,
            ),
          ).size;
        return {
          labels: values.map((node) => node.scrollWidth <= node.clientWidth + 1),
          navigation: rows(".ui-calendar-navigation button"),
          presets: rows(".ui-date-range-presets button"),
          overflow: [
            el,
            ...el.querySelectorAll(
              ".ui-date-range-content,.ui-calendar-navigation,.ui-date-range-footer",
            ),
          ].some((node) => node.scrollWidth > node.clientWidth + 1),
        };
      });
      expect(results.labels).toEqual([true, true]);
      expect(results.overflow).toBe(false);
      if (size === "100%") {
        expect(results.navigation).toBe(1);
        expect(results.presets).toBe(1);
      }
      const days = popup.locator(".ui-calendar-day:enabled");
      await days.nth(7).click();
      await days.nth(17).click();
      await expect(popup.locator(".ui-calendar-range-middle")).toHaveCount(9);
      await expect(popup.locator(".ui-date-range-footer .ui-button")).toBeEnabled();
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  }
});

test("segmented filters and views share a track and recover from rapid changes", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openControls(page, "/navigation");
  const groups = page.locator(".ui-choice-group[data-segmented]");
  await expect(groups).toHaveCount(2);
  const surfaces = await groups.evaluateAll((nodes) =>
    nodes.map((el) => {
      const css = getComputedStyle(el);
      const option = el.querySelector(".ui-choice > span");
      if (!option) throw new Error("Missing selection");
      const inset = parseFloat(css.paddingLeft) + parseFloat(css.borderLeftWidth);
      const radius = parseFloat(getComputedStyle(option).borderTopLeftRadius);
      return {
        surface: [css.backgroundColor, radius, css.columnGap],
        outline: css.boxShadow,
        gap: parseFloat(css.columnGap),
        inset,
        radiusDelta: parseFloat(css.borderTopLeftRadius) - radius,
        embedded: !!el.closest(".ui-panel-toolbar, .ui-filter-surface"),
      };
    }),
  );
  expect(surfaces[0]?.surface).toEqual(surfaces[1]?.surface);
  for (const track of surfaces) {
    expect(track.outline === "none").toBe(track.embedded);
    expect(track.inset).toBe(track.embedded ? 0 : track.gap);
    expect(track.radiusDelta).toBe(track.inset);
  }
  const group = groups.last();
  const radios = group.getByRole("radio");
  await radios.first().focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  await expect(radios.last()).toBeChecked();
  await expect(group.locator("[data-moving-selection]")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.keyboard.press("ArrowLeft");
  await expect(radios.first()).toBeChecked();
  await expect(group.locator("[data-moving-selection]")).toHaveCount(0);
});

test("switch, checkbox, layered dialog and toast remain usable on a narrow phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await openControls(page);
  const toggle = page.getByRole("switch", { name: "Ukázat stavy" });
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  const check = page.locator(".checkbox-field input").first();
  await check.press("Space");
  await expect(check).toBeChecked();
  const open = page.getByRole("button", { name: "Otevřít náhled" });
  await open.press("Enter");
  const dialog = page.locator("dialog[open]");
  const select = dialog.locator(".ui-select-control");
  await select.click();
  await expect(dialog.locator(".ui-select-popup input")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(select).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await page.getByRole("button", { name: "Informace", exact: true }).click();
  const toast = page.locator(".ui-toast");
  await expect(toast).toBeVisible();
  expect(await toast.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await toast.getByRole("button").click();
  await expect(toast).toBeHidden();
});

test("clock keeps two-digit choices legible at double type size", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await openControls(page, "/navigation");
  const trigger = page.locator(".ui-date-range-control").last();
  await trigger.waitFor();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
    document.documentElement.dataset.corners = "round";
  });
  await trigger.click();
  const clock = page.locator(".ui-clock");
  const choices = clock.getByRole("radio");
  await expect(choices).toHaveCount(36);
  const clipped = await clock
    .locator(".ui-choice > span")
    .evaluateAll((nodes) =>
      nodes
        .filter(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 ||
            el.lastElementChild?.getClientRects().length !== 1,
        )
        .map((el) => el.textContent),
    );
  expect(clipped).toEqual([]);
  expect(await clock.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await clock.getByRole("radio", { name: "23", exact: true }).click();
  await expect(clock.getByRole("radio", { name: "23", exact: true })).toBeChecked();
  await clock.getByRole("radio", { name: "55", exact: true }).click();
  await page.locator(".ui-date-range-footer .ui-button").click();
  await expect(trigger).toContainText("23:55");
});

test("an existing toast stays anchored throughout dialog motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 840 });
    await openControls(page);
    await page.getByRole("button", { name: "Informace", exact: true }).click();
    const toast = page.locator(".ui-toast");
    await expect(toast).toHaveCSS("opacity", "1");
    await toast.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((animation) => animation.finished));
    });
    const samples = await toast.evaluateHandle((element) => {
      const first = element.getBoundingClientRect();
      let drift = 0;
      let frame = 0;
      const measure = () => {
        const rect = document.querySelector(".ui-toast")?.getBoundingClientRect();
        drift = rect
          ? Math.max(
              drift,
              Math.abs(rect.right - first.right),
              Math.abs(rect.bottom - first.bottom),
            )
          : Infinity;
        frame = requestAnimationFrame(measure);
      };
      measure();
      return () => {
        cancelAnimationFrame(frame);
        return drift;
      };
    });
    await page.getByRole("button", { name: "Otevřít náhled" }).click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toHaveCSS("transform", "none");
    await expect(toast.getByRole("button")).toBeVisible();
    if (width === 320) await page.keyboard.press("Escape");
    else await page.mouse.click(10, 10);
    await expect(page.locator("dialog[data-exiting],dialog[open]")).toHaveCount(0);
    expect(await samples.evaluate((stop) => stop())).toBeLessThan(1);
    await samples.dispose();
  }
});

test("action rows fill narrow panels and labelled filters align with search", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [route, selector] of [
    ["", ".ui-panel-toolbar:has(.ui-button)"],
    ["/navigation", ".ui-panel-toolbar:has(input[type=search])"],
  ] as const) {
    await openControls(page, route);
    const toolbar = page.locator(selector);
    await toolbar.waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 400, 1280]) {
      await page.setViewportSize({ width, height: 840 });
      for (const size of [100, 200]) {
        await page.evaluate((size) => {
          const root = document.documentElement;
          root.style.fontSize = `${size}%`;
          root.dataset.corners = "round";
          root.classList.toggle("dark", size === 200);
        }, size);
        const metrics = await toolbar.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const children = Array.from(el.children, (c) => c.getBoundingClientRect());
          const rows = new Map<number, number>();
          for (const rect of children) rows.set(rect.top, rect.right);
          return {
            gap: Math.max(...Array.from(rows.values(), (right) => box.right - right)),
            overflow: el.scrollWidth - el.clientWidth,
            bottoms: children.map((r) => r.bottom),
            stacked: rows.size === children.length,
          };
        });
        expect(metrics.overflow).toBeLessThanOrEqual(1);
        if (route) {
          const spacing = await toolbar.evaluate((el) => {
            const css = getComputedStyle(el);
            return [css.paddingInlineStart, css.paddingBlockStart, css.rowGap, css.columnGap];
          });
          expect(new Set(spacing).size).toBe(1);
        }
        if (!route && width <= 400) expect(metrics.gap).toBeLessThan(1);
        if (route && width === 1280 && size === 100)
          expect(metrics.bottoms[0]).toBe(metrics.bottoms[1]);
        if (width === 320 && size === 200) expect(metrics.stacked).toBe(true);
      }
    }
  }
});

test("date, range and clock actions share both edges with the footer", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [route, index, selector] of [
    ["", 0, ".ui-date-range-presets button"],
    ["", 1, ".ui-date-range-presets button"],
    ["/navigation", 1, ".ui-clock .ui-choice"],
  ] as const) {
    await openControls(page, route);
    const trigger = page.locator(".ui-date-range-control").nth(index);
    await trigger.waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, corners, size] of [
      [1280, "soft", "100%"],
      [400, "subtle", "100%"],
      [320, "round", "100%"],
      [320, "round", "200%"],
    ] as const) {
      await page.setViewportSize({ width, height: 840 });
      await page.evaluate(
        ({ corners, size }) => {
          document.documentElement.dataset.corners = corners;
          document.documentElement.style.fontSize = size;
        },
        { corners, size },
      );
      await trigger.click();
      const popup = page.locator(".ui-date-range-popup");
      await expect(popup.locator(selector).first()).toBeVisible();
      const spacing = await popup.evaluate((el, selector) => {
        const css = getComputedStyle(el);
        const inset = parseFloat(css.paddingInlineStart);
        const gaps: number[] = [];
        for (const choice of el.querySelectorAll(selector)) {
          const previous = choice.previousElementSibling;
          if (!previous?.matches(selector)) continue;
          const current = choice.getBoundingClientRect();
          const before = previous.getBoundingClientRect();
          gaps.push(
            current.top === before.top ? current.left - before.right : current.top - before.bottom,
          );
        }
        const ruler = document.createElement("span");
        ruler.style.cssText = "position:absolute;width:var(--menu-inset)";
        el.append(ruler);
        const expected = ruler.getBoundingClientRect().width;
        ruler.remove();
        return { inset, gaps, expected, between: parseFloat(css.rowGap) };
      }, selector);
      expect(spacing.inset).toBe(spacing.expected);
      expect(spacing.between).toBe(spacing.inset);
      expect(spacing.gaps.length).toBeGreaterThan(0);
      for (const gap of spacing.gaps) expect(Math.abs(gap - spacing.inset)).toBeLessThan(1);
      const footer = await popup
        .locator(".ui-date-range-footer .ui-button")
        .evaluate((el) => el.getBoundingClientRect().toJSON());
      if (!route) {
        const presets = popup.locator(".ui-date-range-presets").first();
        const calendar = popup.locator(".ui-calendar");
        const bounds = await presets.evaluate((el) => el.getBoundingClientRect().top);
        const bottom = await calendar.evaluate((el) => el.getBoundingClientRect().bottom);
        expect(bounds - bottom).toBeCloseTo(spacing.inset);
        const face = await popup.locator(".ui-date-range-footer .ui-button").evaluate((el) => {
          const style = getComputedStyle(el, "::before");
          const rect = el.getBoundingClientRect();
          const container = el.closest(".ui-date-range-popup");
          if (!container) throw new Error("Missing picker");
          const parent = getComputedStyle(container);
          const edge = container.getBoundingClientRect().bottom;
          return {
            bottom:
              edge - parseFloat(parent.borderBottomWidth) - rect.bottom + parseFloat(style.bottom),
            shift: style.transform === "none" ? 0 : new DOMMatrixReadOnly(style.transform).m42,
          };
        });
        expect(face.bottom).toBeCloseTo(spacing.inset);
        expect(face.shift).toBe(0);
        const apply = popup.locator(".ui-date-range-footer .ui-button");
        await expect(apply).toBeDisabled();
        await presets.getByRole("button", { name: "Dnes", exact: true }).click();
        await expect(apply).toBeEnabled();
        expect(await apply.evaluate((el) => el.getBoundingClientRect().height)).toBe(footer.height);
      }
      const rows = await popup.locator(selector).evaluateAll((elements) => {
        const bounds = new Map<number, { left: number; right: number }>();
        for (const el of elements) {
          const { top, left, right } = el.getBoundingClientRect();
          const row = bounds.get(top);
          bounds.set(top, { left: row?.left ?? left, right });
        }
        return [...bounds.values()];
      });
      for (const row of rows) {
        expect(Math.abs(row.left - footer.left)).toBeLessThan(1);
        expect(Math.abs(row.right - footer.right)).toBeLessThan(1);
      }
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
    }
  }
});

test("corner close targets and glyphs share the corner centre of their overlay", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page);
  const dates = page.locator(".ui-date-range-control");
  await dates.first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, corners, size, density] of [
    [320, "round", "200%", "relaxed"],
    [400, "subtle", "100%", "compact"],
    [320, "round", "100%", "standard"],
    [1280, "soft", "100%", "standard"],
  ] as const) {
    await page.setViewportSize({ width, height: 840 });
    await page.evaluate(
      ({ corners, size, density }) => {
        Object.assign(document.documentElement.dataset, { corners, density });
        document.documentElement.style.fontSize = size;
      },
      { corners, size, density },
    );
    for (const [trigger, selector] of [
      [page.getByRole("button", { name: "Informace", exact: true }), ".ui-toast"],
      [page.getByRole("button", { name: "Otevřít náhled" }), "dialog[open]"],
      [dates.first(), ".ui-date-range-popup"],
      [dates.last(), ".ui-date-range-popup"],
    ] as const) {
      await trigger.click();
      const overlay = page.locator(selector);
      const close = overlay.locator("button:has(.lucide-x)");
      await expect(close).toBeVisible();
      const offsets = await overlay.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return [...el.querySelectorAll("button:has(.lucide-x),button .lucide-x")].map((node) => {
          const rect = node.getBoundingClientRect();
          return [rect.top - box.top, box.right - rect.right] as const;
        });
      });
      expect(offsets).toHaveLength(2);
      for (const [top, right] of offsets) expect(Math.abs(top - right)).toBeLessThan(1);
      const error = await close.evaluate((button, selector) => {
        const surface = button.closest(selector);
        if (!surface) throw new Error(selector);
        const outer = surface.getBoundingClientRect();
        const inner = button.getBoundingClientRect();
        // prohlizec omezi skutecny polomer na polovinu kratsi strany
        const radius = (node: Element, box: DOMRect) =>
          Math.min(
            parseFloat(getComputedStyle(node).borderTopRightRadius),
            box.width / 2,
            box.height / 2,
          );
        const delta = radius(surface, outer) - radius(button, inner);
        return Math.max(
          Math.abs(inner.top - outer.top - delta),
          Math.abs(outer.right - inner.right - delta),
        );
      }, selector);
      expect(error, selector).toBeLessThan(1);
      const target = await close.boundingBox();
      expect(target?.width).toBeGreaterThanOrEqual(44);
      expect(target?.height).toBeGreaterThanOrEqual(44);
      await close.click();
      await expect(overlay).toBeHidden();
    }
  }
});

test("toast icons follow the status palette independently of the accent", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page);
  for (const [name, type, tone] of [
    ["Hotovo", "success", "success"],
    ["Informace", "info", "info"],
    ["Upozornění", "warning", "warning"],
    ["Chyba", "error", "destructive"],
  ] as const) {
    const trigger = page.getByRole("button", { name, exact: true });
    await trigger.click();
    const notice = page.locator(`.ui-toast[data-type="${type}"]`);
    await expect(notice).toBeVisible();
    if (type === "error") await page.keyboard.press("F6");
    await expect(notice).toHaveAccessibleDescription(name);
    const color = await notice.evaluate((el, tone) => {
      const sample = document.createElement("span");
      sample.style.color = `var(--status-${tone})`;
      el.append(sample);
      const result = getComputedStyle(sample).color;
      sample.remove();
      return result;
    }, tone);
    await expect(notice.locator(".ui-feedback-icon")).toHaveCSS("color", color);
    await notice.getByRole("button").click();
    await expect(notice).toBeHidden();
  }
});

test("dialog fades follow overflow and respect increased contrast", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce", contrast: "no-preference" });
  await openControls(page);
  await page.getByRole("button", { name: "Otevřít náhled" }).click();
  const dialog = page.locator("dialog[open]");
  const content = dialog.locator(":scope > .dialog-content");
  await expect(content).toBeVisible();
  const blur = () => dialog.evaluate((el) => getComputedStyle(el, "::backdrop").backdropFilter);
  await expect.poll(blur).toBe("blur(4px)");
  await content.evaluate((el) => {
    const row = document.createElement("div");
    row.style.height = "160vh";
    row.style.flexShrink = "0";
    el.append(row);
    el.scrollTop = 0;
  });
  await expect(content).toHaveAttribute("data-fade-bottom", "");
  await expect(content).not.toHaveAttribute("data-fade-top", "");
  await content.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(content).toHaveAttribute("data-fade-top", "");
  await expect(content).not.toHaveAttribute("data-fade-bottom", "");
  await page.emulateMedia({ contrast: "more" });
  await expect.poll(blur).toBe("none");
  await expect(content).toHaveCSS("mask-image", "none");
  await content.evaluate((el) => el.lastElementChild?.remove());
  await expect(content).not.toHaveAttribute("data-fade-top", "");
  await expect(content).not.toHaveAttribute("data-fade-bottom", "");
});
