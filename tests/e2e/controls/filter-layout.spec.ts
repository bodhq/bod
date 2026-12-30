import { expect, test } from "@playwright/test";

import { openControls } from "../support/controls";

test("filter rows keep their edges with wrapped labels and changing density", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page, "/navigation");
  const grid = page.locator('.ui-form-grid[data-layout="filters"]');
  await grid.waitFor();
  const settings = page.locator('button[aria-controls="specimen-settings"]');
  if ((await settings.getAttribute("aria-expanded")) === "true") await settings.click();
  await page.evaluate(() => document.fonts.ready);
  await grid
    .locator("label")
    .first()
    .evaluate((label) => {
      label.textContent = Array(3).fill(label.textContent).join(" ");
    });
  for (const width of [320, 400, 720, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const scale of [100, 200]) {
      for (const density of ["compact", "standard", "relaxed"]) {
        const result = await grid.evaluate(
          (el, { scale, density }) => {
            const root = document.documentElement;
            root.style.fontSize = `${scale}%`;
            root.dataset.corners = "round";
            root.dataset.density = density;
            root.classList.toggle("dark", scale === 200);
            const controls = Array.from(el.querySelectorAll(".ui-control"), (n) =>
              n.getBoundingClientRect(),
            );
            const rows = new Map<number, DOMRect>();
            for (const rect of controls) rows.set(Math.round(rect.top), rect);
            const right =
              el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight);
            const toolbar = document.querySelector(".ui-panel-toolbar:has(input[type=search])");
            const search = toolbar?.querySelector("input");
            const strip = toolbar?.querySelector(".ui-choice-group");
            if (!toolbar || !search || !strip) throw new Error("Missing search toolbar");
            return {
              rows: rows.size,
              clipped: [...strip.querySelectorAll(".ui-choice > span > span")].some(
                (label) => label.scrollWidth > label.clientWidth + 1,
              ),
              gap: Math.max(...Array.from(rows.values(), (r) => Math.abs(right - r.right))),
              overflow: Math.max(
                el.scrollWidth - el.clientWidth,
                toolbar.scrollWidth - toolbar.clientWidth,
              ),
              stripGap: Math.abs(
                search.getBoundingClientRect().right - strip.getBoundingClientRect().right,
              ),
            };
          },
          { scale, density },
        );
        expect(result.clipped).toBe(false);
        expect(result.overflow).toBeLessThanOrEqual(1);
        expect(result.gap).toBeLessThan(1);
        if (width <= 400) expect(result.stripGap).toBeLessThan(1);
        if (scale === 100) expect(result.rows).toBe(width <= 400 ? 3 : width === 720 ? 2 : 1);
      }
    }
  }
});

test("unlabelled search and long options share the panel inset at large type", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page, "/navigation");
  const toolbar = page.locator(".ui-panel-toolbar:has(input[type=search])");
  await toolbar.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const dimensions = await toolbar.evaluate((el) => {
    document.documentElement.style.fontSize = "200%";
    el.querySelector(".ui-field > label")?.remove();
    const label = el.querySelector(".ui-choice > span > span");
    const search = el.querySelector("input[type=search]");
    const strip = el.querySelector(".ui-choice-group");
    if (!label || !search || !strip) throw new Error("Missing filter");
    label.textContent = Array(4).fill(label.textContent).join(" ");
    const rect = strip.getBoundingClientRect();
    return {
      inset: parseFloat(getComputedStyle(el).paddingTop),
      gap: rect.top - search.getBoundingClientRect().bottom,
      overflow: Math.max(
        label.scrollWidth - label.clientWidth,
        label.scrollHeight - label.clientHeight,
        strip.scrollWidth - strip.clientWidth,
      ),
    };
  });
  expect(dimensions.gap).toBeCloseTo(dimensions.inset);
  expect(dimensions.overflow).toBeLessThanOrEqual(1);
});

test("searchable filter recovers from no matches without moving the trigger", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page, "/navigation");
  const trigger = page.locator('.ui-form-grid[data-layout="filters"] .ui-control').first();
  await trigger.press("Enter");
  const popup = page.locator(".ui-select-popup");
  const search = popup.locator("input");
  await expect(search).toBeFocused();
  const before = await trigger.boundingBox();
  await search.fill("xyz");
  const empty = popup.getByRole("status");
  await expect(empty).toBeVisible();
  expect(
    await empty.evaluate((n) => {
      const box = n.getBoundingClientRect();
      const menu = n.closest(".ui-select-popup");
      if (!menu) throw new Error("Missing menu");
      return Math.abs(
        menu.getBoundingClientRect().bottom -
          box.bottom -
          parseFloat(getComputedStyle(menu).paddingBottom) -
          menu.clientTop,
      );
    }),
  ).toBeLessThan(1);
  await search.fill("B");
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(trigger).toHaveText("B");
  await expect(trigger).toBeFocused();
  expect(await trigger.boundingBox()).toEqual(before);
  await trigger.press("Enter");
  await search.fill("xyz");
  await search.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("B");
});

test("search and filter track share a centre with the card corners", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", contrast: "no-preference" });
  await openControls(page, "/navigation");
  const toolbar = page.locator(".ui-panel-toolbar:has(input[type=search])");
  await toolbar.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await toolbar.locator(".ui-field > label").evaluate((label) => label.remove());
  for (const width of [320, 400, 720, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const corners of ["subtle", "soft", "round"]) {
      for (const dark of [true, false]) {
        const errors = await toolbar.evaluate(
          (card, { dark, corners }) => {
            document.documentElement.dataset.corners = corners;
            document.documentElement.classList.toggle("dark", dark);
            const input = card.querySelector("input[type=search]");
            const track = card.querySelector(".ui-choice-strip");
            const option = track?.querySelector(".ui-choice > span");
            if (!input || !track || !option) throw new Error("Missing controls");
            const box = card.getBoundingClientRect();
            const field = input.getBoundingClientRect();
            const row = track.getBoundingClientRect();
            const inset = field.left - box.left;
            const radius = (el: Element) => parseFloat(getComputedStyle(el).borderTopLeftRadius);
            const failures = [];
            const same = (a: number, b: number, name: string) => {
              if (Math.abs(a - b) > 0.5) failures.push(name);
            };
            same(field.top - box.top, inset, "top");
            same(box.right - row.right, inset, "right");
            same(box.bottom - row.bottom, inset, "bottom");
            if (field.right < row.left) same(field.height, row.height, "height");
            same(radius(card), radius(track) + inset, "card");
            same(radius(track), radius(input), "field");
            same(
              radius(track),
              radius(option) + option.getBoundingClientRect().top - row.top,
              "option",
            );
            if (getComputedStyle(input).backgroundColor !== getComputedStyle(track).backgroundColor)
              failures.push("surface");
            if (getComputedStyle(input).borderTopColor !== "rgba(0, 0, 0, 0)")
              failures.push("resting border");
            return failures;
          },
          { dark, corners },
        );
        expect(errors, JSON.stringify({ dark, corners, width })).toEqual([]);
      }
    }
  }
  const input = toolbar.locator("input[type=search]");
  await input.focus();
  await expect(input).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  await input.blur();
  await page.evaluate(() => {
    document.documentElement.dataset.highContrast = "true";
  });
  await expect(input).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
});

test("filter selects, date and time share the search geometry and retain focus cues", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce", contrast: "no-preference" });
  await openControls(page, "/navigation");
  const grid = page.locator('.ui-form-grid[data-layout="filters"]');
  await grid.waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 400, 720, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const density of ["compact", "standard", "relaxed"]) {
      const samples = await grid.evaluate((form, density) => {
        document.documentElement.dataset.density = density;
        document.documentElement.dataset.corners = "round";
        const search = document.querySelector(".ui-panel-toolbar input[type=search]");
        if (!search) throw new Error("Missing search");
        return [search, ...form.querySelectorAll(".ui-control")].map((el) => {
          const style = getComputedStyle(el);
          return [
            style.backgroundColor,
            style.borderTopColor,
            style.borderRadius,
            style.minBlockSize,
          ];
        });
      }, density);
      expect(samples).toHaveLength(4);
      for (const sample of samples.slice(1)) expect(sample).toEqual(samples[0]);
    }
  }
  for (const control of await grid.locator(".ui-control").all()) {
    await control.press("Enter");
    await expect(control).toHaveAttribute("aria-expanded", "true");
    await expect(control).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await page.keyboard.press("Escape");
    await expect(control).toBeFocused();
  }
});

test("standalone and combined filters use the same visible inset and safe label axis", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page, "/navigation");
  const standalone = page.locator('.ui-panel > .ui-choice-group[data-variant="filter"]');
  await standalone.waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const corners of ["subtle", "soft", "round"]) {
      const samples = await standalone.evaluate((solo, corners) => {
        document.documentElement.dataset.corners = corners;
        const mixed = document.querySelector(".ui-panel-toolbar:has(input[type=search])");
        const field = document.querySelector('.ui-form-grid[data-layout="filters"] .ui-field');
        const label = field?.querySelector("label");
        const select = field?.querySelector(".ui-select-value");
        if (!mixed || !label || !select) throw new Error("Missing labelled filters");
        const axis =
          label.getBoundingClientRect().left + parseFloat(getComputedStyle(label).paddingLeft);
        const edges = [solo, mixed].map((panel) => {
          const option = panel.querySelector(".ui-choice:last-child > span");
          if (!option) throw new Error("Missing option");
          const box = panel.getBoundingClientRect();
          const face = option.getBoundingClientRect();
          return [box.right - face.right, box.bottom - face.bottom, face.height];
        });
        return { edges, offset: axis - select.getBoundingClientRect().left };
      }, corners);
      expect(samples.edges[0]).toEqual(samples.edges[1]);
      expect(Math.abs(samples.offset)).toBeLessThan(1);
    }
  }
});

test("four statuses align with their fields and wrap in pairs on phones", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page, "/navigation");
  const grid = page.locator('.ui-form-grid[data-layout="filters"]');
  await grid.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await grid.evaluate((form) => {
    const choice = document
      .querySelector('.ui-panel > .ui-choice-group[data-layout="grid"]')
      ?.cloneNode(true) as HTMLElement;
    if (!choice) throw new Error("Missing fixed filter");
    const field = form.firstElementChild;
    if (!field) throw new Error("Missing field");
    form.setAttribute("inert", "");
    form.append(field.cloneNode(true));
    for (const item of Array.from(choice.children)) choice.append(item.cloneNode(true));
    choice.querySelectorAll(".ui-choice > span").forEach((face, i) => {
      face.textContent = ["All", "Published", "Draft", "Withdrawn"][i] ?? "";
    });
    form.append(choice);
  });
  for (const width of [320, 400, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    const result = await grid.evaluate((form) => {
      const fields = Array.from(form.querySelectorAll(".ui-control"), (el) =>
        el.getBoundingClientRect(),
      );
      const faces = Array.from(form.querySelectorAll(".ui-choice > span"), (el) =>
        el.getBoundingClientRect(),
      );
      return {
        row: new Set(faces.map((box) => box.top)).size,
        width: new Set(faces.map((box) => Math.round(box.width))).size,
        offset: Math.max(...faces.map((box, i) => Math.abs(box.left - (fields[i]?.left ?? 0)))),
        columns: new Set(fields.map((box) => box.left)).size,
        overflow: form.scrollWidth - form.clientWidth,
      };
    });
    expect(result.width).toBe(1);
    expect(result.overflow).toBeLessThanOrEqual(1);
    if (width <= 400) expect(result.row).toBe(2);
    if (result.columns === 4) expect(result.offset).toBeLessThan(1);
  }
});
