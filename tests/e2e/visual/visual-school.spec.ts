import { expect, test } from "@playwright/test";

import { capture, compare } from "../support/visual-capture";
import { example } from "../support/visual-example";

test.use({ timezoneId: "Europe/Prague" });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-07T08:15:00+02:00"));
  await example(page, "modules/timetable/web/tests/VisualExamples.tsx");
  await page.locator(".cycle-lookup").waitFor({ timeout: 8000 });
  await page.evaluate(() => document.fonts.ready);
});
test("bell summaries stay compact beside a longer locked record", async ({ page }) => {
  const list = page.getByRole("list", { name: "Test bells" });
  const rows = list.locator(".ui-record-row");
  await expect(rows).toHaveCount(2);
  await expect(list.locator(".preparation-axis")).toHaveCount(0);
  await expect(rows.last()).toContainText("08:00–09:40");
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const boxes = await rows.evaluateAll((items) =>
      items.map((row) => {
        const title = row.querySelector("h3")?.getBoundingClientRect();
        const summary = row.querySelector(".ui-value-group")?.getBoundingClientRect();
        const content = row.querySelector(".ui-record-content");
        if (!title || !summary || !content) throw new Error("Missing bell summary");
        return {
          height: row.clientHeight,
          gap: summary.top - title.bottom,
          expected: parseFloat(getComputedStyle(content).rowGap),
          overflow: row.scrollWidth - row.clientWidth,
        };
      }),
    );
    expect(new Set(boxes.map((box) => box.height)).size).toBe(1);
    for (const box of boxes) {
      expect(box.gap).toBeCloseTo(box.expected, 0);
      expect(box.overflow).toBeLessThanOrEqual(1);
    }
  }
});

test("cycle and bells", async ({ page }) => {
  const weeks = page.locator(".cycle-lookup li");
  await expect(weeks.locator("time")).toHaveCount(4);
  expect(
    await weeks
      .locator("time")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("datetime"))),
  ).toEqual(["2026-09-07", "2026-09-14", "2026-09-21", "2026-09-28"]);
  await expect(weeks.locator("strong")).toHaveText([/A$/, /B$/, /A$/, /B$/]);
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const boxes = await weeks.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect()),
    );
    expect(new Set(boxes.map((box) => box.top)).size).toBe(width < 512 ? 2 : 1);
    expect(new Set(boxes.map((box) => box.height)).size).toBe(1);
    expect(boxes.every((box) => box.left >= 0 && box.right <= width)).toBe(true);
  }
  await expect(page.locator(".preparation-axis li")).toHaveText([/08:00.*08:45/, /08:55.*09:40/]);
});

test("preparation separates required and optional items and preserves context", async ({
  page,
}) => {
  const note = page.getByRole("note");
  await expect(note).toHaveCount(1);
  await expect(note.locator("svg").first()).toBeVisible();
  await expect(note.getByRole("button")).toHaveCount(1);
  await note.getByRole("button").click();
  await expect(page.locator("output[data-step]")).toHaveAttribute("data-step", "versions");
  const directory = page.locator(".preparation-directory");
  await expect(directory.locator(".ui-panel").first().locator(".ui-record-row")).toHaveCount(4);
  await expect(directory.locator(".ui-panel").last().locator(".ui-record-row")).toHaveCount(2);
  await directory
    .locator(".ui-panel")
    .last()
    .locator(".ui-record-row")
    .first()
    .getByRole("button")
    .click();
  await expect(page.locator("output[data-step]")).toHaveAttribute("data-step", "calendar");
  const selection = page.locator(".ui-selection-bar");
  await expect(selection.getByRole("status")).toHaveText("Vybráno 2");
  await selection.getByRole("button", { name: "Zrušit výběr" }).press("Enter");
  await expect(selection).toHaveCount(0);
  await expect(note).toBeVisible();
});

for (const width of [320, 400, 1280]) {
  test(`timetable restores both views pixel for pixel at ${width}px`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 900 });
    const panel = page.locator(".timetable-workspace");
    const board = panel.locator(".timetable-board");
    const modes = panel.locator(".schedule-modes");
    await expect(modes.locator("[role=radiogroup]")).toHaveCount(width < 544 ? 1 : 2);
    const snapshots = new Map<string, Buffer>();
    for (const theme of ["light", "dark", "light", "dark"]) {
      for (const view of ["week", "day"]) {
        if ((await board.getAttribute("data-view")) !== view) {
          await modes
            .locator("label")
            .filter({ hasText: view === "day" ? /^Den$/ : /^Týden$/ })
            .click();
          await page.mouse.move(0, 0);
        }
        await expect(board).toHaveAttribute("data-view", view);
        await expect(board.locator(view === "day" ? ".timetable-agenda" : "thead")).toBeVisible();
        const key = `${view} ${theme}`;
        // Keep the viewport origin stable after Playwright scrolls the mode switch into view.
        await panel.evaluate((element) =>
          element.scrollIntoView({ block: "start", behavior: "instant" }),
        );
        const image = await capture(panel, theme);
        const first = snapshots.get(key);
        if (first) await compare(page, first, image, key);
        else snapshots.set(key, image);
      }
    }
    for (const view of ["week", "day"]) {
      expect(snapshots.get(`${view} light`)).not.toEqual(snapshots.get(`${view} dark`));
    }
  });

  test(`timetable toolbar, lesson context and day switch at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const board = page.locator(".timetable-board");
    const bar = page.locator(".schedule-tools");
    await expect(board).toHaveAttribute("data-view", "week");
    const rect = () =>
      bar.evaluate((e) => {
        const b = e.getBoundingClientRect();
        return [b.x, b.width, b.height];
      });
    // po zmene viewportu vyckame na prepnuti cele listy do ciloveho rezimu
    await expect(bar.locator(".schedule-modes [role=radiogroup]")).toHaveCount(width < 544 ? 1 : 2);
    const before = await rect();
    const more = bar.locator(".schedule-icons button:visible").last();
    await more.click();
    await expect(page.locator(".schedule-menu-actions")).toBeVisible();
    expect(await rect()).toEqual(before);
    await page.keyboard.press("Escape");
    await expect(page.locator(".schedule-menu-actions")).toBeHidden();
    await expect(board.locator("thead")).toContainText("08:00");
    const lesson = board.locator(".timetable-lesson-content").first();
    await expect(lesson).toContainText("204");
    await lesson.press("Enter");
    const teacher = page.getByText("Test Teacher", { exact: true }).last();
    await expect(teacher).toBeVisible();
    await expect(page.getByText("08:00–08:45", { exact: true }).last()).toBeVisible();
    await expect(page.getByText("108", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(teacher).toBeHidden();
    await bar.locator(".schedule-modes label").filter({ hasText: /^Den$/ }).click();
    await expect(board).toHaveAttribute("data-view", "day");
    await expect(board.locator(".timetable-agenda")).toContainText("204");
    expect(await rect()).toEqual(before);
    await bar
      .locator(".schedule-modes label")
      .filter({ hasText: /^Týden$/ })
      .click();
    await expect(board).toHaveAttribute("data-view", "week");
    expect(await rect()).toEqual(before);
  });
}

test("every planning step belongs to a single phase and plans come first", async ({ page }) => {
  const model = await page.locator("[data-phases]").evaluate((node) => ({
    phases: JSON.parse(node.getAttribute("data-phases") ?? "[]") as string[][],
    steps: JSON.parse(node.getAttribute("data-steps") ?? "[]") as string[],
  }));
  expect(model.phases).toHaveLength(3);
  expect(model.phases[0]?.slice(0, 2)).toEqual(["plans", "prepare"]);
  expect(model.phases.flat().sort()).toEqual(model.steps.sort());
  expect(new Set(model.steps).size).toBe(model.steps.length);
  const preview = page
    .locator("section")
    .filter({ has: page.locator(".cycle-preview") })
    .last();
  await expect(preview.locator("h1,h2,h3")).toHaveText(["Týdny výuky"]);
  await expect(preview.locator(".panel-description")).toContainText("7. 9. 2026");
});

test("current and next lessons remain unique while searching and recover after an empty result", async ({
  page,
}) => {
  await page.locator(".schedule-icons button:visible").first().click();
  const titles = page.locator(".schedule-results [data-result] strong");
  await expect(titles).toHaveText([/^Teď.*Matematika/, /^Další.*Fyzika/]);
  const input = page.locator(".schedule-lookup input").first();
  await input.fill("XYZ123");
  await expect(titles).toHaveCount(0);
  await expect(page.locator(".schedule-results [role=status]")).toBeVisible();
  await input.fill("fyz");
  await expect(titles).toHaveText(["Fyzika"]);
  await input.press("Enter");
  await expect(page.locator("output[data-step]")).toHaveText("Fyzika");
  await expect(page.locator(".schedule-results")).toBeHidden();
});

test("week distributes spare height around a taller day and keeps scrolled cells readable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 800 });
  const week = page.locator(".timetable-week");
  await expect(week.locator("tbody tr")).toHaveCount(2);
  await week.evaluate((area) => {
    const body = area.querySelector("tbody");
    const day = body?.rows[1];
    if (!body || !day) throw new Error("Missing weekday");
    while (body.rows.length < 5) body.append(day.cloneNode(true));
    area.style.setProperty("--day-count", "5");
    // Reserve room for a wrapped change notice on one day.
    day.cells[1]?.style.setProperty("height", "10rem");
  });
  const overflow = () => week.evaluate((area) => area.scrollHeight - area.clientHeight);
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1180, height: 420 });
  await expect.poll(overflow).toBeGreaterThan(1);
  await week.evaluate((area) => area.scrollTo({ top: area.scrollHeight, behavior: "instant" }));
  await expect.poll(() => week.evaluate((area) => area.scrollTop)).toBeGreaterThan(0);
  await expect(week).toHaveCSS("mask-image", "none");
  await expect
    .poll(() =>
      week.evaluate((area) => {
        const header = area.querySelector("thead th")?.getBoundingClientRect();
        const last = area.querySelector("tbody tr:last-child")?.getBoundingClientRect();
        const box = area.getBoundingClientRect();
        return (
          !!header && !!last && Math.abs(header.top - box.top) < 1 && last.bottom <= box.bottom + 1
        );
      }),
    )
    .toBe(true);
  await week.evaluate((area) => area.scrollTo({ top: 0, behavior: "instant" }));
  await expect
    .poll(() =>
      week.evaluate((area) => {
        const heading = area.querySelector("thead th")?.getBoundingClientRect();
        const first = area.querySelector("tbody tr")?.getBoundingClientRect();
        if (!heading || !first) throw new Error("Missing week header or first day");
        return first.top - heading.bottom;
      }),
    )
    .toBeGreaterThan(0);
});
