import { expect, test } from "@playwright/test";

import { openControls } from "../support/controls";
import { example } from "../support/visual-example";

for (const width of [320, 400, 1280]) {
  test(`record layout and keyboard actions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openControls(page, "/records");
    const table = page.locator(".ui-data-table").first();
    await table.waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const badge = page.locator('.ui-group-list .ui-badge[data-kind="status"]');
    const icon = badge.locator(':scope > .ui-badge-icon[aria-hidden="true"] > svg');
    await expect(badge.locator("svg")).toHaveCount(1);
    await expect(icon).toBeVisible();
    for (const scale of [100, 200]) {
      await page.evaluate((size) => {
        const root = document.documentElement;
        root.dataset.corners = "round";
        root.classList.toggle("dark", size === 200);
        root.style.fontSize = `${size}%`;
      }, scale);
      const symbol = await icon.boundingBox();
      const label = await badge.locator(".ui-badge-label").boundingBox();
      if (!symbol || !label) throw new Error("Missing status icon or label");
      expect(symbol.x + symbol.width).toBeLessThan(label.x);
      await expect(async () => {
        const layout = await page.evaluate(() => {
          function rect(selector: string) {
            const node = document.querySelector(selector);
            if (!node) throw new Error(selector);
            return node.getBoundingClientRect();
          }
          const actions = rect(".ui-group-list .page-actions");
          const first = rect(".ui-group-list .page-actions > button");
          const row = rect(".ui-flat-list .ui-record-row");
          const disclosure = rect(".ui-disclosure-summary");
          const arrow = rect(".ui-flat-list .ui-record-chevron");
          const section = rect(".panel-header .ui-section-indicator");
          const end = rect(".ui-disclosure-indicator");
          const number = rect(".ui-table tbody td[data-numeric]");
          const last = rect(".ui-table tbody td[data-numeric]:last-child");
          return {
            aligned:
              Math.max(section.right, arrow.right, end.right) -
                Math.min(section.right, arrow.right, end.right) <=
              1,
            uniform: row.height === disclosure.height,
            paired: Math.abs(number.top - last.top) < 1,
            full: Math.abs(actions.width - first.width) < 1,
            overflow: [
              ...document.querySelectorAll(
                ".ui-data-table,.ui-group-list .page-actions,.ui-flat-list,.ui-disclosure-summary",
              ),
            ]
              .filter((el) => el.scrollWidth > el.clientWidth + 1)
              .map((el) => el.className),
          };
        });
        expect(layout.aligned).toBe(true);
        expect(layout.overflow).toEqual([]);
        if (scale === 100) expect(layout.uniform).toBe(true);
        if (width <= 400) expect(layout.paired).toBe(scale === 100);
        if (width === 320) expect(layout.full).toBe(true);
      }).toPass({ timeout: 2500 });
    }
    const summary = page.locator(".ui-disclosure-summary").first();
    await summary.press("Enter");
    await expect(summary.locator("..")).toHaveJSProperty("open", true);
    const select = table.locator(".ui-record-target").nth(1);
    await select.press("Space");
    await expect(select).toHaveAttribute("aria-pressed", "true");
    await expect(badge).toHaveCount(0);
    const actions = page.locator(".ui-group-list .page-actions");
    await actions.locator(":scope > button").press("Tab");
    await expect(actions.locator("a")).toBeFocused();
    await page.keyboard.press("Tab");
    const menu = actions.locator(".ui-row-actions button[popovertarget]");
    await expect(menu).toBeFocused();
    await menu.press("Enter");
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toBeFocused();
  });
}

for (const width of [320, 1150]) {
  test(`group filters and stable detail navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await example(page, "modules/school/web/tests/GroupExample.tsx");
    const filters = page.locator(".ui-master-detail-navigation .ui-pane-filters");
    await expect(filters).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const geometry = await filters.evaluate((node) => {
      const [input, choices] = Array.from(node.children, (child) => child.getBoundingClientRect());
      if (!input || !choices) throw new Error("Missing group filters");
      const box = node.getBoundingClientRect();
      return [
        input.left - box.left,
        choices.left - box.left,
        input.width - choices.width,
        input.height,
        choices.height,
        choices.top - input.bottom,
      ];
    });
    expect(geometry).toEqual([0, 0, 0, 44, 44, 6]);
    const search = filters.getByRole("searchbox");
    await search.fill("xyz");
    const items = page.locator("[data-pane-trigger]");
    await expect(items).toHaveCount(0);
    await search.clear();
    await filters.locator(".ui-choice").last().click();
    await expect(items).toHaveCount(2);
    await items.first().click();
    const detail = page.locator(".ui-master-detail-content");
    const find = detail.getByRole("searchbox");
    await find.fill("ID-B");
    await expect(detail.getByText("Test A")).toHaveCount(0);
    await expect(detail.getByText("Test B")).toBeVisible();
    const tabs = detail.locator(".ui-view-filters .ui-choice");
    const bounds = () =>
      tabs.evaluateAll((nodes) =>
        nodes.map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          return [x, y, width, height];
        }),
      );
    const before = await bounds();
    await tabs.nth(1).click();
    await expect(find).toHaveCount(0);
    expect(await bounds()).toEqual(before);
    await tabs.first().click();
    await expect(find).toHaveValue("ID-B");
    expect(await detail.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });
}

for (const width of [320, 800, 1150]) {
  test(`journal sidebar filters and lesson selection at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await example(page, "modules/classbook/web/tests/JournalExample.tsx");
    const panel = page.locator(".journal-context");
    const filters = panel.locator(".ui-pane-filters").first();
    await expect(filters).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const geometry = await filters.evaluate((node) => {
      const box = node.getBoundingClientRect();
      let top = box.top;
      return Array.from(node.children, (child) => {
        const row = child.getBoundingClientRect();
        const size = [row.left - box.left, row.width - box.width, row.height, row.top - top];
        top = row.bottom;
        return size;
      });
    });
    expect(geometry).toEqual([
      [0, 0, 44, 0],
      [0, 0, 44, 6],
      [0, 0, 44, 6],
      [0, 0, 44, 6],
    ]);
    const state = page.locator("output");
    await filters.locator(".day-navigator button").last().click();
    await expect(state).toContainText("2026-09-11");
    await filters.locator(".ui-choice").first().click();
    await expect(state).toContainText("own");
    await filters.getByRole("combobox").click();
    await page.getByRole("option", { name: "1.B" }).click();
    await expect(state).toContainText("own b");
    const picker = panel.locator(width < 768 ? ".journal-mobile" : ".journal-desktop");
    await expect(picker).toBeVisible();
    await filters.locator(".ui-choice").last().click();
    await expect(state).toContainText("own b open");
    if (width < 768) await expect(picker).toBeHidden();
    else await expect(picker.locator(".ui-choice")).toHaveCount(1);
    await filters.locator(".ui-choice").nth(2).click();
    await expect(picker).toBeVisible();
    await expect(state).toContainText("own b all");
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });
}

for (const width of [320, 810, 1150]) {
  test(`teaching loads distinguish missing and zero hours at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await example(page, "modules/timetable/web/tests/TeachingLoadsExample.tsx");
    const filters = page.locator(".load-filters");
    await expect(filters).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const geometry = () =>
      filters.evaluate((el) =>
        Array.from(el.children, (n) => {
          const { x, y, width, height } = n.getBoundingClientRect();
          return { x, y, width, height };
        }),
      );
    const before = await geometry();
    expect(before.map((n) => n.height)).toEqual([44, 44, 44, 44]);
    expect(new Set(before.map((n) => n.y)).size).toBe(width === 320 ? 4 : width === 810 ? 2 : 1);
    const search = filters.getByRole("searchbox");
    await search.fill("Test");
    await filters.locator(".ui-choice").last().click();
    await filters.locator(".load-status button").click();
    await expect(search).toHaveValue("");
    await expect(filters.getByRole("radio").first()).toBeChecked();
    expect(await geometry()).toEqual(before);
    const rows = page.locator(".load-matrix tbody tr");
    await expect(rows).toHaveCount(3);
    const heights = await rows.evaluateAll((items) =>
      items.map((row) => row.getBoundingClientRect().height),
    );
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(0.5);
    expect(
      await page.locator(".load-matrix").evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBe(0);
    const cells = page.locator(".load-quantity");
    await expect(cells.first()).toContainText("3");
    await expect(cells.nth(1).locator(".ui-badge")).toHaveCount(0);
    await expect(cells.nth(2).locator(".ui-badge")).toHaveCount(1);
    const input = page.locator(".load-edit input");
    await input.fill("0");
    await expect(page.locator("output")).toHaveText("1");
    await page.locator(".load-edit button").click();
    await expect(input).toHaveValue("2");
    await expect(page.locator("output")).toHaveText("0");
    await input.fill("4");
    await input.press("Enter");
    await expect(page.locator("output")).toHaveText("review");
  });
}

test("scroll fades stay inside the journal frame", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await example(page, "modules/classbook/web/tests/JournalExample.tsx");
  const frame = page.locator(".journal-context");
  const content = frame.locator(".ui-pane-scroll");
  await frame.evaluate((el) => {
    el.style.maxBlockSize = "240px";
  });
  await expect(content).toHaveAttribute("data-fade-bottom", "");
  await expect(content).not.toHaveAttribute("data-fade-top", "");
  await content.evaluate((el) => {
    el.scrollTop = 60;
  });
  await expect(content).toHaveAttribute("data-fade-top", "");
  await expect(content).not.toHaveCSS("mask-image", "none");
  await expect(frame).toHaveCSS("mask-image", "none");
  await expect(frame).not.toHaveCSS("box-shadow", "none");
  await content.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(content).not.toHaveAttribute("data-fade-bottom", "");
});

test("the module fade leaves the sticky journal outline intact", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await example(page, "modules/classbook/web/tests/JournalExample.tsx");
  const frame = page.locator(".journal-context");
  await frame.evaluate(async (panel) => {
    await document.fonts.ready;
    const journal = panel.closest(".lesson-journal");
    const detail = journal?.querySelector("output");
    if (!journal || !detail) throw new Error("Missing journal detail");
    const main = document.createElement("main");
    main.className = "app-main";
    main.style.cssText = "position:fixed;inset:0";
    const bar = document.createElement("header");
    bar.className = "module-topbar";
    bar.textContent = "Deník výuky";
    journal.before(main);
    main.append(bar, journal);
    main.style.setProperty("--module-bar-height", `${bar.offsetHeight}px`);
    detail.style.height = "160vh";
    main.scrollTop = 100;
  });
  const main = page.locator(".app-main:has(.journal-context)").last();
  await expect(frame).toHaveCSS("position", "sticky");
  const box = await frame.boundingBox();
  if (!box) throw new Error("Missing journal");
  const clip = { ...box, x: box.x + 40, width: box.width - 80, height: 24 };
  const before = await page.screenshot({ clip });
  await main.evaluate((element) => element.setAttribute("data-fade-top", ""));
  const mask = await main
    .locator(".module-topbar")
    .evaluate((bar) => getComputedStyle(bar, "::after").maskImage);
  expect(mask).toContain("gradient");
  expect((await page.screenshot({ clip })).equals(before)).toBe(true);
});
