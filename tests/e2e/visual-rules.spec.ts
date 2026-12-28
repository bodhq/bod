import { expect, type Page, test } from "@playwright/test";

import { example } from "./visual-example";

// porovnavame hotovou geometrii po aplikaci motivu, vcetne skutecne hrany rodice
async function measure(page: Page, sample: "records" | "steps") {
  return page.evaluate((sample) => {
    const errors = new Set<string>();
    const root = document.documentElement;
    const px = Number.parseFloat;
    let setting = "";
    function equal(rule: string, a: number, b: number, tolerance = 0.5) {
      if (!(Math.abs(a - b) <= tolerance) && errors.size < 10)
        errors.add(`${setting} ${rule}: ${a} / ${b}`);
    }

    function records() {
      const lists = document.querySelectorAll(
        ".ui-plain-list:has(> .ui-record-row[data-interactive])",
      );
      if (!lists.length) throw new Error("Missing interactive record list");
      let mixed = false;
      for (const list of lists) {
        const rows = [...list.querySelectorAll(":scope > .ui-record-row")];
        if (
          rows.some((row) => row.querySelector("p")) &&
          rows.some((row) => !row.querySelector("p"))
        )
          mixed = true;
        const outer = list.getBoundingClientRect();
        const card = getComputedStyle(list);
        const first = rows[0]?.getBoundingClientRect();
        if (!first?.height) throw new Error("Missing visible record");
        for (const [index, row] of rows.entries()) {
          const box = row.getBoundingClientRect();
          equal("row height", box.height, first.height, 1);
          const paint = getComputedStyle(row, "::before");
          const target = row.querySelector(".ui-record-target");
          if (!target || paint.content === "none") throw new Error("Missing row highlight");
          const focus = getComputedStyle(target, "::after");
          for (const side of ["left", "right", "top", "bottom"] as const)
            equal(`target ${side}`, px(focus[side]), px(paint[side]));
          if (index !== 0 && index !== rows.length - 1) continue;
          const top = index === 0;
          const vertical = top
            ? box.top - outer.top + px(paint.top)
            : outer.bottom - box.bottom + px(paint.bottom);
          for (const left of [true, false]) {
            const horizontal = left
              ? box.left - outer.left + px(paint.left)
              : outer.right - box.right + px(paint.right);
            const corner = top
              ? left
                ? "borderTopLeftRadius"
                : "borderTopRightRadius"
              : left
                ? "borderBottomLeftRadius"
                : "borderBottomRightRadius";
            const radius = Math.min(px(paint[corner]), px(paint.height) / 2, px(paint.width) / 2);
            equal(`${corner} inset`, horizontal, vertical);
            equal(`${corner} centre`, px(card[corner]), radius + vertical);
            equal(`${corner} focus`, px(focus[corner]), px(paint[corner]));
          }
        }
      }
      if (!mixed) throw new Error("Missing optional description sample");
    }

    function steps() {
      const markers = document.querySelectorAll(".step-progress-link > .step-progress-number");
      if (!markers.length) throw new Error("Missing step markers");
      for (const marker of markers) {
        const link = marker.parentElement;
        if (!link) throw new Error("Missing step container");
        const style = getComputedStyle(link);
        const box = link.getBoundingClientRect();
        const child = marker.getBoundingClientRect();
        if (style.flexDirection === "column") {
          equal("stacked step", box.left + box.width / 2, child.left + child.width / 2);
          continue;
        }
        const radius = Math.min(
          px(getComputedStyle(marker).borderTopLeftRadius),
          child.width / 2,
          child.height / 2,
        );
        equal("step inset", child.left - box.left, child.top - box.top);
        equal("step centre", px(style.borderTopLeftRadius), radius + child.left - box.left);
      }
    }

    for (const scale of [100, 200])
      for (const density of ["compact", "standard", "relaxed"])
        for (const corners of ["subtle", "soft", "round"]) {
          setting = [scale, density, corners].join("/");
          root.style.fontSize = `${scale}%`;
          root.dataset.density = density;
          root.dataset.corners = corners;
          if (sample === "records") records();
          else steps();
        }
    return [...errors];
  }, sample);
}

for (const [sample, route, selector] of [
  ["records", "records", ".ui-plain-list > .ui-record-row[data-interactive]"],
  ["steps", "navigation", ".step-progress-number"],
] as const) {
  test(`visual rules · ${sample}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/app/dev/ui/${route}`);
    await page.locator(selector).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 400, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await measure(page, sample), `${sample} ${width}`).toEqual([]);
    }
  });
}

test("status icons and labels stay together at double size", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/dev/ui/records");
  const badge = page.locator('.ui-record-row h3 > .ui-badge[data-kind="status"]').first();
  await badge.waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const failures = await badge.evaluate((element) => {
      const root = document.documentElement;
      const title = element.parentElement;
      const icon = element.querySelector(".ui-badge-icon[aria-hidden=true] > svg");
      const label = element.querySelector(".ui-badge-label");
      if (!title || !icon || !label || element.querySelectorAll("svg").length !== 1)
        throw new Error("Missing status text or single decorative icon");
      const errors = [];
      for (const scale of [100, 200]) {
        root.style.fontSize = `${scale}%`;
        root.dataset.highContrast = String(scale === 200);
        for (const variant of ["plain", "soft"]) {
          element.setAttribute("data-variant", variant);
          label.textContent = "Změna rozvrhu čeká na potvrzení vyučujícím";
          const em = Number.parseFloat(getComputedStyle(element).fontSize);
          const glyph = icon.getBoundingClientRect();
          const text = label.getBoundingClientRect();
          const box = element.getBoundingClientRect();
          const heading = title.getBoundingClientRect();
          const state = `${scale}% ${variant}`;
          if (Math.abs(glyph.width - em) > 0.1 || Math.abs(glyph.height - em) > 0.1)
            errors.push(`${state} expected ${em}px icon, got ${glyph.width}x${glyph.height}`);
          if (Math.abs(text.left - glyph.right - 0.35 * em) > 0.1)
            errors.push(`${state} gap ${text.left - glyph.right}px instead of ${0.35 * em}px`);
          if (
            box.left < heading.left - 1 ||
            box.right > heading.right + 1 ||
            label.scrollWidth > label.clientWidth + 1 ||
            text.bottom > box.bottom + 1
          )
            errors.push(`${state} clipped label`);
          if (window.innerWidth <= 400 && getComputedStyle(title).flexDirection !== "column")
            errors.push(`${state} expected a stacked status`);
        }
      }
      return errors;
    });
    expect(failures, `status at ${width}px`).toEqual([]);
  }
});

test("planner navigation keeps the same targets across phases", async ({ page }) => {
  await example(page, "modules/timetable/web/tests/NavigationExample.tsx");
  const buttons = page.locator(".step-progress button");
  await expect(buttons).toHaveCount(3);
  await page.evaluate(() => document.fonts.ready);
  const geometry = () =>
    page
      .locator(
        [
          ".step-progress button",
          ".step-progress-number",
          ".planner-workspace > .responsive-navigation .nav-link",
          ".planner-workspace > .responsive-navigation .responsive-navigation-toggle",
          ".app-sidebar .nav-link",
          ".app-sidebar .nav-label",
          ".ui-choice",
        ].join(","),
      )
      .evaluateAll((nodes) => {
        const row = document.querySelector(".planner-context-row")?.getBoundingClientRect();
        if (!row) throw new Error("Missing planner header");
        return nodes.map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          // podkategorie maji jiny obsah, samostatne seznamy merime od jejich vlastniho zacatku
          const origin = node.closest(".app-sidebar, .ui-choice-group")?.getBoundingClientRect();
          return [x, y - (origin?.top ?? row.top), width, height].map(Math.round);
        });
      });
  const switchPhases = async (width: number) => {
    const before = await geometry();
    for (const index of [1, 2, 0]) {
      await buttons.nth(index).click();
      await expect(page.locator(".step-progress li").nth(index)).toHaveAttribute(
        "aria-current",
        "step",
      );
      expect(await geometry(), String(width)).toEqual(before);
    }
  };
  for (const width of [1144, 1440, 1105, 1104, 768, 400, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await switchPhases(width);
    const toggle = page.locator(".planner-context-switch");
    if (await toggle.isVisible()) {
      await toggle.click();
      await switchPhases(width);
      await toggle.click();
    }
  }
});
