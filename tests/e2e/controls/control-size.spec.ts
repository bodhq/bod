import { expect, test } from "@playwright/test";

import { openControls } from "../support/controls";

test("single-line controls match the visible face of a segmented field", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page, "/navigation");
  const track = page.locator(".ui-choice-group[data-segmented]").last();
  await track.waitFor();
  const markup = await track.evaluate((el) => el.outerHTML);

  await openControls(page);
  await page.locator(".ui-switch").first().waitFor();
  await page.evaluate(async (markup) => {
    await document.fonts.ready;
    // merime jednoradkove prvky bez vlivu zalomeni textu v uzkem sloupci ukázky
    const sample = document.createElement("div");
    sample.id = "size-sample";
    sample.inert = true;
    sample.style.cssText =
      "display:grid;place-items:start;position:fixed;inset:0;visibility:hidden";
    sample.innerHTML = markup;
    for (const selector of [
      "input.ui-control",
      ".ui-select-control",
      ".ui-date-range-control",
      '.ui-button[data-size="default"]',
      '.ui-navigation-button[data-size="default"]',
      ".ui-switch",
      ".switch-field",
      ".checkbox-field",
      ".ui-slider",
    ]) {
      const element = document.querySelector(selector);
      if (!element) throw new Error(selector);
      sample.append(element.cloneNode(true));
    }
    for (const label of sample.querySelectorAll(".ui-choice > span")) label.textContent = "A";
    for (const date of sample.querySelectorAll(".ui-date-range-control .ui-select-value"))
      date.textContent = "Dnes";
    for (const button of sample.querySelectorAll(".ui-button, .ui-navigation-button"))
      button.textContent = "OK";
    for (const copy of sample.querySelectorAll(
      ".ui-control-copy, .checkbox-field > span:last-child",
    ))
      copy.textContent = "A";
    const action = sample.querySelector(".ui-button");
    if (!action) throw new Error("Missing action");
    for (const size of ["sm", "lg", "icon"]) {
      const button = action.cloneNode(true) as HTMLElement;
      button.dataset.size = size;
      sample.append(button);
    }
    const skeleton = document.createElement("span");
    skeleton.className = "ui-skeleton";
    skeleton.dataset.variant = "control";
    sample.append(skeleton);
    document.body.append(sample);
  }, markup);

  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const errors = await page.locator("#size-sample").evaluate((sample) => {
      const root = document.documentElement;
      const errors: string[] = [];
      const input = sample.querySelector("input.ui-control");
      if (!input) throw new Error("Missing input");
      for (const density of ["compact", "standard", "relaxed"]) {
        for (const corners of ["subtle", "soft", "round"]) {
          for (const theme of ["light", "dark"]) {
            Object.assign(root.dataset, { density, corners, theme });
            root.classList.toggle("dark", theme === "dark");
            for (const size of ["100%", "200%"]) {
              root.style.fontSize = size;
              const reference = input.getBoundingClientRect().height;
              for (const item of sample.children) {
                const face = item.querySelector(".ui-choice > span") ?? item;
                const height = face.getBoundingClientRect().height;
                if (reference < 44 || Math.abs(height - reference) > 0.1)
                  errors.push(
                    [density, corners, theme, size, item.className, height, reference].join(" "),
                  );
              }
            }
          }
        }
      }
      return errors;
    });
    expect(errors.slice(0, 5), String(width)).toEqual([]);
  }

  await page.setViewportSize({ width: 320, height: 900 });
  const date = page.locator("#size-sample .ui-date-range-control");
  const box = await date.evaluate((button) => {
    const value = button.querySelector(".ui-select-value");
    if (!value) throw new Error("Missing date");
    button.removeAttribute("data-range");
    const initial = button.clientHeight;
    value.textContent = "Od 1. září 2026 do 31. ledna 2027";
    return {
      grew: button.clientHeight > initial,
      fits:
        button.scrollHeight <= button.clientHeight &&
        button.scrollWidth <= button.clientWidth &&
        value.scrollWidth <= value.clientWidth &&
        value.scrollHeight <= value.clientHeight,
    };
  });
  expect(box).toEqual({ grew: true, fits: true });
});

test("entry glass follows the bottom of a landscape viewport while scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 757 });
  await page.goto("/login");
  await page.locator("form input").first().waitFor();
  const glass = page.locator(".login-glass");
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    for (const height of [757, 380, 870]) {
      await page.setViewportSize({ width: 1180, height });
      for (const y of [0, 100]) {
        await page.evaluate((offset) => window.scrollTo(0, offset), y);
        await expect
          .poll(() =>
            glass.evaluate((el) => {
              const art = el.querySelector("canvas") ?? el;
              return Math.abs(art.getBoundingClientRect().bottom - innerHeight);
            }),
          )
          .toBeLessThan(1);
      }
      // Samotný rozměr vrstvy neodhalí oříznuté vykreslení v prohlížeči.
      const strip = (x: number) =>
        page.screenshot({
          clip: { x, y: height - 2, width: 100, height: 2 },
        });
      const background = await strip(1050);
      await expect.poll(async () => (await strip(0)).equals(background)).toBe(false);
    }
  }
});
