import { resolve } from "node:path";

import { expect, type Page, test } from "@playwright/test";

import { openControls } from "../support/controls";
import { example } from "../support/visual-example";
import { fixtures, widths } from "../support/visual-inventory";
import { inspectSpacing, inspectSpecimen, rules, scan, settle } from "../support/visual-scan";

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
    await openControls(page, `/${route}`);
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
  await openControls(page, "/records");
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
          const iconGap = Number.parseFloat(
            getComputedStyle(root).getPropertyValue("--bod-space-1"),
          );
          const glyph = icon.getBoundingClientRect();
          const text = label.getBoundingClientRect();
          const box = element.getBoundingClientRect();
          const heading = title.getBoundingClientRect();
          const state = `${scale}% ${variant}`;
          if (Math.abs(glyph.width - em) > 0.1 || Math.abs(glyph.height - em) > 0.1)
            errors.push(`${state} expected ${em}px icon, got ${glyph.width}x${glyph.height}`);
          if (Math.abs(text.left - glyph.right - iconGap) > 0.1)
            errors.push(`${state} gap ${text.left - glyph.right}px instead of ${iconGap}px`);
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

test("daily lessons show change badges with available previous values", async ({ page }) => {
  await example(page, "modules/timetable/web/tests/LessonChangesExample.tsx", "?day");
  const cards = page.locator(".timetable-agenda .timetable-lesson-content");
  await expect(cards).toHaveCount(6);
  await expect(cards.nth(0).locator(".ui-badge")).toHaveCount(0);
  await expect(cards.nth(1).locator(".ui-badge")).toHaveText(/Suplování|Substitution/);
  await expect(cards.nth(1)).toHaveAccessibleName(/Jan Černý.*Eva Novotná/);
  await expect(cards.nth(2)).toHaveAccessibleName(/108.*D202/);
  await expect(cards.nth(3).locator('.ui-badge[data-tone="warning"]')).toBeVisible();
  await expect(cards.nth(4)).toHaveAccessibleName(/0?7:00.*12:00/);
  await expect(cards.nth(5).locator(".ui-badge")).toHaveCount(2);
  await expect(cards.nth(5)).not.toContainText("Jan Černý");
  for (const width of [320, 740]) {
    await page.setViewportSize({ width, height: 900 });
    await settle(page, width);
    expect(
      await cards.evaluateAll((nodes) => nodes.every((el) => el.scrollWidth <= el.clientWidth + 1)),
    ).toBe(true);
  }
});

test("weekly lesson changes preserve alignment and accessible descriptions", async ({ page }) => {
  await example(page, "modules/timetable/web/tests/LessonChangesExample.tsx");
  const cards = page.locator(".timetable-grid .timetable-lesson-content");
  await expect(cards).toHaveCount(6);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [930, 1100, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await settle(page, width);
    const layout = await cards.evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return [
          rect.height,
          ...[".timetable-lesson-code", ".timetable-context-room", ".timetable-lesson-teacher"].map(
            (selector) => {
              const item = node.querySelector(selector);
              if (!item) throw new Error(selector);
              return item.getBoundingClientRect().top - rect.top;
            },
          ),
        ].map(Math.round);
      }),
    );
    expect(layout).toHaveLength(6);
    for (const card of layout) expect(card, String(width)).toEqual(layout[0]);
  }
  await expect(cards.nth(1).locator(".timetable-lesson-teacher svg")).toBeVisible();
  await expect(cards.nth(2).locator(".timetable-context-room svg")).toBeVisible();
  await expect(cards.nth(3)).toHaveAccessibleName(/Zrušeno|Cancelled/i);
  await expect(cards.nth(4).locator(".timetable-lesson-subject svg")).toBeVisible();
  await expect(cards.nth(5)).toHaveAccessibleName(/Suplování · Změna učebny/);
  await expect(cards.nth(5).locator(".timetable-change-icon:visible")).toHaveCount(2);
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
          ".planner-context-row[data-narrow] > :last-child .ui-select-control",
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
    const compact = page.locator(
      ".planner-context-row[data-narrow] > :last-child .ui-select-control",
    );
    if (width < 528) await expect(compact).toBeVisible();
    else await expect(buttons).toHaveCount(3);
    await settle(page, width);
    const before = await geometry();
    for (const index of [1, 2, 0]) {
      if (width < 528) {
        await compact.click();
        await page.locator(".ui-select-option").nth(index).click();
        await expect(compact).toHaveText(new RegExp(`^${index + 1}[.]`));
        expect(await geometry(), String(width)).toEqual(before);
        continue;
      }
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
      const selectors = page.locator("#planner-context-selectors");
      const path = toggle.locator(".planner-context-path");
      await expect(selectors).toBeHidden();
      if (width >= 528) await expect(path).toBeVisible();
      const closed = await geometry();
      await toggle.click();
      await expect(selectors).toBeVisible();
      await expect(path).toBeHidden();
      expect(await geometry(), String(width)).toEqual(closed);
      await switchPhases(width);
      await toggle.click();
      await expect(selectors).toBeHidden();
      expect(await geometry(), String(width)).toEqual(closed);
    }
  }
});

test("period arrows follow the date field across densities and widths", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await example(page, "modules/classbook/web/tests/JournalExample.tsx");
  const period = page.locator(".journal-context .day-navigator").first();
  await expect(period).toBeVisible();
  for (const width of [320, 800, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    for (const density of ["compact", "standard", "relaxed"]) {
      const sizes = await period.evaluate((node, density) => {
        document.documentElement.dataset.density = density;
        return Array.from(
          node.querySelectorAll("button"),
          (button) => button.getBoundingClientRect().height,
        );
      }, density);
      expect(sizes, `${density} ${width}`).toEqual(Array(3).fill(density === "relaxed" ? 48 : 44));
    }
  }
});

test("sidebar groups keep one gap between hovered headings and active links", async ({ page }) => {
  await example(page, "modules/timetable/web/tests/NavigationExample.tsx", "?groups");
  const rail = page.locator(".app-sidebar");
  const heading = rail.getByRole("button", { name: "Výuka" });
  await expect(rail.locator("a").first()).toHaveAttribute("aria-current", "page");
  const gaps = () =>
    rail.evaluate((node) => {
      const rows = Array.from(node.querySelectorAll(".nav-group-toggle, a.nav-link"))
        .filter((el) => !el.closest("[inert]"))
        .map((el) => el.getBoundingClientRect());
      return rows.flatMap((row, i) => {
        const previous = rows[i - 1];
        return previous ? [row.top - previous.bottom] : [];
      });
    });
  await heading.hover();
  await expect.poll(gaps).toEqual([6, 6, 6, 6]);
  await heading.click();
  await expect.poll(gaps).toEqual([6, 6]);
  await heading.click();
  await expect.poll(gaps).toEqual([6, 6, 6, 6]);
  const toggle = page.getByRole("button", { name: "Přepnout panel" });
  await toggle.click();
  await expect.poll(gaps).toEqual([6, 6]);
  await toggle.click();
  await expect.poll(gaps).toEqual([6, 6, 6, 6]);
});

test("emoji and conversation search share a single panel inset", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await example(page, "modules/communication/web/tests/SpacingExample.tsx");
  await page.getByRole("button", { name: "Emoji" }).click();
  await expect(page.locator(".ui-emoji-picker input")).toBeVisible();
  for (const density of ["compact", "standard", "relaxed"]) {
    const edges = await page.evaluate((density) => {
      document.documentElement.dataset.density = density;
      function offsets(container: string, child: string) {
        const panel = document.querySelector(container);
        const box = panel?.getBoundingClientRect();
        const field = panel?.querySelector(child)?.getBoundingClientRect();
        if (!box || !field) throw new Error(child);
        return [field.left - box.left, box.right - field.right];
      }
      function gap(first: string, second: string) {
        const a = document.querySelector(first)?.getBoundingClientRect();
        const b = document.querySelector(second)?.getBoundingClientRect();
        if (!a || !b) throw new Error(second);
        return b.top - a.bottom;
      }
      return [
        gap(".ui-emoji-picker input", ".ui-emoji-viewport"),
        gap(".communication-directory-body > .panel-header", ".communication-inbox-search"),
        ...offsets(".ui-popover:has(.ui-emoji-picker)", ".ui-emoji-picker input"),
        ...offsets(".communication-directory", ".communication-inbox-search"),
      ];
    }, density);
    expect(edges.map(Math.round), density).toEqual([12, 12, 13, 13, 13, 13]);
  }
});

test("toolbar actions stay with the calendar period and keep the page inset", async ({ page }) => {
  await example(page, "apps/web/tests/HeaderActionsExample.tsx");
  const toolbar = page.locator(".ui-panel-toolbar");
  const create = toolbar.getByRole("button", { name: /Přidat událost|Add event/ });
  await expect(create).toBeVisible();
  for (const width of [320, 400, 520, 768, 1280]) {
    await settle(page, width);
    expect((await inspectSpacing(page)).issues, String(width)).toEqual([]);
    expect(await toolbar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const range = await toolbar.locator(".calendar-range").boundingBox();
    const button = await create.boundingBox();
    if (!range || !button) throw new Error("Missing calendar controls");
    if (width >= 400) {
      expect(button.x).toBeGreaterThanOrEqual(range.x + range.width);
      expect(Math.abs(button.y + button.height / 2 - range.y - range.height / 2)).toBeLessThan(1);
    } else {
      expect(button.y).toBeGreaterThanOrEqual(range.y + range.height);
      await expect(create.locator(".button-content > span")).toBeVisible();
    }
  }
  await create.click();
  await expect(page.locator("output")).toBeVisible();
  await page.addStyleTag({ content: ".module-layout-content {padding-top:0}" });
  await create.evaluate((el) => document.querySelector(".panel-header")?.append(el));
  const { issues } = await inspectSpacing(page);
  expect(issues.some((issue) => issue.includes("heading top inset"))).toBe(true);
  expect(issues.some((issue) => issue.includes("primary action in heading"))).toBe(true);
});

test("toolbar actions detect oversized fields and misplaced buttons", async ({ page }) => {
  await page.setContent(`<style>.ui-panel-toolbar{display:flex;flex-wrap:wrap;width:800px;gap:8px}.ui-field{height:44px;flex:1 1 14rem}</style>
 <div class="ui-panel-toolbar"><div class="ui-field"></div><div class="ui-field"></div><button class="ui-button">+</button></div>`);
  expect((await inspectSpacing(page)).issues).toEqual([]);
  await page.addStyleTag({ content: ".ui-field {flex-basis:100%}" });
  expect((await inspectSpacing(page)).issues).toContain("toolbar wrapped despite available space");
  await page.locator("button").evaluate((el) => el.parentElement?.prepend(el));
  expect((await inspectSpacing(page)).issues).toContain("toolbar action before filters");
});

test("page descriptions are visible and distinct on every page heading", async ({ page }) => {
  await page.setContent(`<main class="module-layout-content">
    ${["Context", "", "Repeated", "Hidden"]
      .map(
        (text, index) =>
          `<header class="panel-header" data-variant="page"><div class="panel-header-copy">
        <h2>${["First", "Second", "Repeated", "Last"][index]}</h2>
        ${text ? `<p class="panel-description" ${index === 3 ? "hidden" : ""}>${text}</p>` : ""}
      </div></header>`,
      )
      .join("")}
  </main>`);
  expect((await inspectSpacing(page)).issues).toEqual([
    "missing page description: Second",
    "missing page description: Repeated",
    "missing page description: Last",
  ]);
});

test("field spacing measures the trigger past popup focus guards", async ({ page }) => {
  await page.setContent(`
    <div class="ui-field" style="display:grid;--field-gap:6px;gap:var(--field-gap)">
      <label for="trigger">Date</label>
      <div class="ui-field-body" style="display:grid">
        <span tabindex="0" style="position:fixed;top:0;height:1px"></span>
        <button id="trigger">Today</button>
      </div>
    </div>`);
  expect(await inspectSpacing(page)).toMatchObject({ checked: 1, issues: [] });
  await page.addStyleTag({ content: "button{margin-top:4px}" });
  expect((await inspectSpacing(page)).issues).toEqual([
    expect.stringContaining("10.00px expected 6px"),
  ]);
});

test("spacing detects drift in a later instance even when the CSS gap is correct", async ({
  page,
}) => {
  await page.setContent(`
    <style>
      .ui-stack { --section-gap: max(8px, 0.75rem); display: flex; flex-direction: column; gap: var(--section-gap) }
    </style>
    <div class="ui-stack"><span>A</span><span>B</span></div>
    <div class="ui-stack"><span>C</span><span>D</span><span>E</span></div>
  `);
  expect(await inspectSpacing(page)).toEqual({ checked: 5, elements: 5, issues: [] });
  await page.addStyleTag({ content: ".ui-stack:last-of-type > :last-child { margin-top: 3px }" });
  expect((await inspectSpacing(page)).issues).toEqual([
    expect.stringContaining("vertical distance: 15.00px expected 12px"),
  ]);
});

test("spacing catches extra navigation margins and a segmented border on any track", async ({
  page,
}) => {
  await page.setContent(`
    <style>
      :root { --track-inset: 6px }
      .responsive-navigation-links { padding: 6px }
      .ui-sub-navigation { height: 44px }
      .ui-choice-group { border: 6px solid }
    </style>
    <div class="responsive-navigation-links"><div class="ui-sub-navigation"></div></div>
    <div class="responsive-navigation-links"><div class="ui-sub-navigation"></div></div>
    <div class="ui-choice-group" data-segmented></div>
  `);
  expect(await inspectSpacing(page)).toEqual({ checked: 12, elements: 3, issues: [] });
  await page.addStyleTag({
    content: `
    .responsive-navigation-links + .responsive-navigation-links > div { margin-top: 6px }
    .ui-choice-group { border-left-width: 12px }
  `,
  });
  expect((await inspectSpacing(page)).issues).toEqual([
    expect.stringContaining("track top: 12.00px expected 6px"),
    expect.stringContaining("segment Left: 12.00px expected 6px"),
  ]);
});

test("spacing measures across unnamed groups even when each gap is on the scale", async ({
  page,
}) => {
  await page.setContent(`
    <style>
      :root { --bod-space-1-5:6px; --bod-space-2:8px; --bod-space-3:12px; --nav-gap:6px }
      nav, div { display:grid; gap:6px }
      section {display:flex;gap:6px}
    </style>
    <nav><div><button>A</button><button>B</button></div>
      <div hidden style="display:none"></div>
      <div><button>C</button><button>D</button></div></nav>
    <section><span>E</span><span>F</span></section>
  `);
  expect((await inspectSpacing(page)).issues).toEqual([]);
  await page.addStyleTag({
    content: "nav {gap:12px} div:last-child {gap:8px} section {column-gap:7px}",
  });
  expect((await inspectSpacing(page)).issues).toEqual([
    expect.stringContaining("columnGap scale: 7.00px"),
    expect.stringContaining("row distance: 12.00px expected 6px"),
    expect.stringContaining("row distance: 8.00px expected 6px"),
  ]);
});

for (const rule of rules) {
  test(`global · ${rule} · public`, async ({ page }) => {
    test.setTimeout(90000);
    await scan(page, rule, false);
  });
  test.describe(`global · ${rule} · app`, () => {
    test.use({ storageState: process.env.BOD_DEMO_STORAGE_STATE });
    test("navigation", async ({ page }) => {
      expect(
        process.env.BOD_DEMO_STORAGE_STATE,
        "Incomplete visual scan: BOD_DEMO_STORAGE_STATE required for protected routes",
      ).toBeTruthy();
      test.setTimeout(600000);
      await scan(page, rule, true);
    });
  });
}

// Include new specimen fixtures automatically, also when CI has no demo session.
const examples = fixtures(resolve(__dirname, "../../.."));

for (const source of examples) {
  test(`global · spacing · fixture · ${source}`, async ({ page }) => {
    await example(page, source);
    await page
      .locator("html[data-example-loaded] body :is(button,input,article,section,h1,h2,h3):visible")
      .first()
      .waitFor();
    for (const width of widths) {
      await inspectSpecimen(page, source, width);
    }
  });
}

test("spacing measures nested card content and catches off-brand text", async ({ page }) => {
  await page.setContent(
    `<style>
    :root{--bod-type-body:16px;--bod-type-regular:400;--text:#111;--panel-padding:16px}
    body{color:var(--text);font:16px sans-serif}
    section{padding:var(--panel-padding);border:1px solid}
  </style>` +
      '<section class="ui-panel" data-surface="card" data-padded="true"><div><header class="panel-header">Test</header><div data-chart="test" style="height:16px"></div></div></section>'.repeat(
        2,
      ),
  );
  expect((await inspectSpacing(page)).issues).toEqual([]);
  await page.addStyleTag({
    content:
      "section:last-of-type header{padding-left:12px;font:700 19px serif;color:red} section:last-of-type > div{margin:4px 8px 6px 0} section:last-of-type [data-chart]{height:0!important}",
  });
  const result = await inspectSpacing(page);
  for (const key of [
    "chart test collapsed",
    "card content inset",
    "card top",
    "card right",
    "card bottom",
    "fontSize",
    "fontWeight",
    "font-family",
    "text color",
  ])
    expect(result.issues).toContainEqual(expect.stringContaining(key));
});
