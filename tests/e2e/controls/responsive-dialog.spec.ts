import { expect, test } from "@playwright/test";

import { openControls } from "../support/controls";
import { example } from "../support/visual-example";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener("error", (event) => {
      if (event.message.includes("ResizeObserver")) {
        document.documentElement.dataset.resizeError = event.message;
      }
    });
  });
});

test.afterEach(async ({ page }) => {
  await expect(page.locator("html")).not.toHaveAttribute("data-resize-error", /.+/);
});

test("detail dialog stays usable when a narrow layout hides its trigger", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1400, height: 840 });
  await example(page, "apps/web/tests/ResponsiveDialog.tsx");
  const open = page.getByRole("button", { name: "Otevřít kartu" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Hodnocení" });
  const action = dialog.getByRole("button", { name: "Změnit obsah" });
  const body = dialog.locator(".dialog-content");
  await expect(action).toBeVisible();
  const initial = await dialog.boundingBox();
  expect(initial?.height).toBeLessThan(400);
  await action.click();
  await expect(body).toHaveAttribute("data-fade-bottom", "");
  await expect(body).toHaveCSS("mask-image", "none");
  const edge = (side: "header" | "footer") =>
    dialog
      .locator(`.dialog-${side}`)
      .evaluate(
        (el, side) =>
          getComputedStyle(el, side === "header" ? "::after" : "::before").content !== "none",
        side,
      );
  await expect.poll(() => edge("footer")).toBe(true);
  // A backdrop filter on the mask clips the gradient in Chromium.
  const transition = (side: "header" | "footer") =>
    dialog.locator(`.dialog-${side}`).evaluate((el, side) => {
      const style = getComputedStyle(el, side === "header" ? "::after" : "::before");
      return [style.maskImage.includes("linear-gradient"), style.backdropFilter];
    }, side);
  await expect.poll(() => transition("footer")).toEqual([true, "none"]);
  await expect.poll(() => edge("header")).toBe(false);
  await body.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect.poll(() => edge("header")).toBe(true);
  await expect.poll(() => transition("header")).toEqual([true, "none"]);
  await expect.poll(() => edge("footer")).toBe(false);
  await body.evaluate((el) => {
    el.scrollTop = 0;
  });
  const expanded = await dialog.boundingBox();
  expect(expanded?.height).toBeGreaterThan(initial?.height ?? 0);
  expect(expanded?.width).toBe(initial?.width);
  await expect(action).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate((el) => el.getAnimations().length)).toBe(0);
  await page.setViewportSize({ width: 320, height: 480 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "24px";
  });
  await expect(open).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect.poll(() => body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  const choices = dialog.getByRole("radio");
  await expect(choices).toHaveCount(5);
  await choices.first().focus();
  for (let i = 1; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect(choices.last()).toBeChecked();
  await page.setViewportSize({ width: 320, height: 260 });
  await expect(dialog).toHaveAttribute("data-scroll-all", "");
  await expect(body).toHaveCSS("overflow-y", "visible");
  const last = dialog.getByText("Výsledek 24");
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  const lastBottom = await last.evaluate((el) => el.getBoundingClientRect().bottom);
  const footerTop = await dialog
    .locator(".dialog-footer")
    .evaluate((el) => el.getBoundingClientRect().top);
  expect(lastBottom).toBeLessThanOrEqual(footerTop);
  await page.setViewportSize({ width: 1400, height: 840 });
  await expect(dialog).not.toHaveAttribute("data-scroll-all", "");
  await expect(body).toHaveAttribute("data-fade-bottom", "");
  await page.setViewportSize({ width: 320, height: 260 });
  await expect(dialog).toHaveAttribute("data-scroll-all", "");
  await action.click();
  await expect(dialog.getByText("Výsledek 24")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Seznam" }).click();
  expect(errors).toEqual([]);
});

test("detail keeps a wrapped heading clear of keyboard targets and releases oversized headings", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await example(page, "apps/web/tests/ResponsiveDetail.tsx");
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "22px";
  });
  await page.getByRole("button", { name: "Ukázat výpočet" }).click();
  const popup = page.locator(".ui-popover:popover-open");
  const bar = popup.locator(".ui-detail-bar");
  await expect(bar).toHaveCSS("position", "sticky");
  await expect
    .poll(() =>
      popup.evaluate(
        (el) =>
          Math.round(parseFloat(getComputedStyle(el).scrollPaddingTop)) -
          (el.querySelector("header")?.offsetHeight ?? 0),
      ),
    )
    .toBe(0);
  await popup.getByRole("button", { name: "Změnit nadpis" }).click();
  await expect(bar).toHaveCSS("position", "static");
  const last = popup.getByRole("button", { name: "Výsledek 24" });
  await last.focus();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(bar).not.toBeInViewport();
  await expect(popup).toHaveAttribute("data-fade-top", "");
  await expect(popup).not.toHaveAttribute("data-fade-bottom", "");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Ukázat výpočet" })).toBeFocused();
});

test("open detail follows viewport changes without resize feedback", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await example(page, "apps/web/tests/ResponsiveDetail.tsx");
  await page.getByRole("button", { name: "Ukázat výpočet" }).click();
  const popup = page.locator(".ui-popover:popover-open");
  await expect(popup).toHaveAttribute("data-positioned", "true");
  for (const [width, height] of [
    [320, 480],
    [1280, 800],
    [360, 740],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        popup.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return (
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.top >= 0 &&
            r.bottom <= innerHeight &&
            el.scrollWidth === el.clientWidth &&
            (innerWidth > 1000 ? r.width > 360 : r.width < innerWidth)
          );
        }),
      )
      .toBe(true);
    await expect(popup).toHaveAttribute("data-fade-bottom", "");
  }
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("source picker adapts to filtered results and keeps the footer accessible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await example(page, "apps/web/tests/ResponsiveSource.tsx");
  const dialog = page.getByRole("dialog", { name: "Úkol" });
  const attach = dialog.getByRole("button", { name: "Přiložit ke zprávě" });
  await expect(attach).toBeVisible();

  const frame = await dialog.boundingBox();
  await dialog.getByRole("button", { name: "Načíst úkoly" }).click();
  const input = dialog.getByRole("searchbox");
  const results = dialog.locator(".ui-record-options");
  await expect(results).toHaveAttribute("data-fade-bottom", "");
  const search = await input.boundingBox();
  await results.evaluate((list) => list.scrollTo(0, list.scrollHeight));
  await expect(results).toHaveAttribute("data-fade-top", "");
  await expect(results.locator("li")).toHaveCount(53);
  expect(await input.boundingBox()).toEqual(search);
  await input.fill("výletu 53");
  await expect(results.locator("li")).toHaveCount(1);
  await expect(results).not.toHaveAttribute("data-fade-top", "");
  await expect(results).not.toHaveAttribute("data-fade-bottom", "");
  await input.press("Enter");
  await expect(attach).toBeEnabled();
  await input.fill("xyz");
  await expect(attach).toBeDisabled();
  await expect(results).toHaveCount(0);
  expect((await dialog.boundingBox())?.width).toEqual(frame?.width);
  await expect(attach).toBeInViewport({ ratio: 1 });
  await input.clear();
  await page.setViewportSize({ width: 320, height: 480 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "22px";
  });
  await expect
    .poll(() =>
      dialog.locator(".dialog-content").evaluate((el) => el.scrollHeight - el.clientHeight),
    )
    .toBe(0);
  await expect(results).toHaveAttribute("data-fade-bottom", "");
  await expect(attach).toBeInViewport({ ratio: 1 });
});

for (const detail of [false, true]) {
  const name = detail ? "popover" : "dialog";
  test(`${name} animates its natural height in both directions`, async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 840 });
    if (detail) await example(page, "apps/web/tests/ResponsiveDetail.tsx", "?short");
    else await example(page, "apps/web/tests/ResponsiveDialog.tsx");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.getByRole("button", { name: detail ? "Ukázat výpočet" : "Otevřít kartu" }).click();
    const dialog = detail ? page.locator(".ui-popover:popover-open") : page.getByRole("dialog");
    const button = dialog.getByRole("button", { name: detail ? "Změnit nadpis" : "Změnit obsah" });
    await expect(button).toBeVisible();
    await dialog.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    const initial = await dialog.evaluate((el: HTMLElement) => el.offsetHeight);
    for (const expand of [true, false]) {
      const heights = await button.evaluate(async (el: HTMLButtonElement) => {
        const panel = el.closest<HTMLElement>("dialog, .ui-popover");
        if (!panel) throw Error("Missing dialog");
        const values = [panel.offsetHeight];
        el.click();
        await Promise.resolve();
        await Promise.resolve();
        const animation = panel.getAnimations().find((item) => {
          const effect = item.effect;
          return (
            effect instanceof KeyframeEffect &&
            effect.getKeyframes().some((frame) => "height" in frame)
          );
        });
        if (animation) {
          const timing = animation.effect?.getComputedTiming();
          const duration = typeof timing?.duration === "number" ? timing.duration : 0;
          if (duration > 0) {
            animation.pause();
            animation.currentTime = duration / 2;
            values.push(panel.offsetHeight);
            animation.currentTime = 0;
            animation.play();
          }
        }
        for (let i = 0; i < 30; i++) {
          await new Promise(requestAnimationFrame);
          values.push(panel.offsetHeight);
          if (i > 2 && !panel.getAnimations().length) break;
        }
        return values;
      });
      expect(new Set(heights).size).toBeGreaterThan(2);
      if (expand) expect(heights.at(-1)).toBeGreaterThan(initial);
      else expect(heights.at(-1)).toBe(initial);
    }
  });
}

test("date and search pickers animate within their available space", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await example(page, "apps/web/tests/ResponsiveFields.tsx");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const picker of ["date", "search"]) {
    await page
      .locator(".ui-select-control")
      .nth(picker === "date" ? 0 : 1)
      .click();
    const popup = page.locator(".ui-select-popup:visible");
    await expect(popup).toBeVisible();
    const [heights] = await Promise.all([
      popup.evaluate(async (panel: HTMLElement) => {
        const samples = [panel.offsetHeight];
        for (let i = 0; i < 45; i++) {
          await new Promise(requestAnimationFrame);
          samples.push(panel.offsetHeight);
        }
        return samples;
      }),
      picker === "date"
        ? popup.getByRole("button", { name: /^Upravit čas/ }).click()
        : popup.locator("input").fill("7"),
    ]);
    if (picker === "date") await expect(popup.locator(".ui-clock")).toBeVisible();
    else await expect(popup.getByRole("option")).toHaveCount(1);
    expect(new Set(heights).size).toBeGreaterThan(2);
    await expect(popup).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
  }
});

test("the compact create hint closes when the button expands", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 400, height: 600 });
  await example(page, "apps/web/tests/HeaderActionsExample.tsx");
  const button = page.getByRole("button", { name: /Přidat událost|Add event/ });
  await expect(button.locator(".button-content > span")).toBeHidden();
  await button.focus();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.setViewportSize({ width: 1360, height: 820 });
  await expect(button.locator(".button-content > span")).toBeVisible();
  await expect(page.getByRole("tooltip")).toBeHidden();
  await expect(button).toBeFocused();
  expect(errors).toEqual([]);
});

test("returning from a nested dialog preserves the focused row and both scroll hints", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 840 });
  await example(page, "apps/web/tests/ResponsiveDialog.tsx");
  await page.getByRole("button", { name: "Otevřít kartu" }).click();
  const dialog = page.getByRole("dialog", { name: "Hodnocení" });
  await page.setViewportSize({ width: 390, height: 600 });
  await dialog.getByRole("button", { name: "Změnit obsah" }).click();
  const trigger = dialog.getByRole("button", { name: "Detail výsledku" });
  await trigger.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const body = dialog.locator(".dialog-content");
  await expect(body).toHaveAttribute("data-fade-top", "");
  await expect(body).toHaveAttribute("data-fade-bottom", "");
  const top = await body.evaluate((el) => el.scrollTop);
  await trigger.click();
  const child = page.getByRole("dialog", { name: "Detail výsledku" });
  await expect(child).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  expect(await child.evaluate((el) => getComputedStyle(el, "::backdrop").backdropFilter)).toBe(
    "blur(4px)",
  );
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(body).toHaveAttribute("data-fade-top", "");
  await expect(body).toHaveAttribute("data-fade-bottom", "");
  expect(await body.evaluate((el) => el.scrollTop)).toBe(top);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 380 });
  // Záhlaví překrývá začátek posuvu. Fokus musí zůstat v čitelné části.
  const nearEdge = await trigger.evaluate((el) => {
    const area = el.closest<HTMLElement>(".dialog-content");
    if (!area) throw new Error("Missing dialog content");
    const header = area.previousElementSibling;
    if (!header) throw new Error("Missing dialog header");
    const start = () => header.getBoundingClientRect().bottom;
    area.scrollTop += el.getBoundingClientRect().top - start() - 34;
    return {
      scroll: area.scrollTop,
      gap: el.getBoundingClientRect().top - start(),
      overlap: start() - area.getBoundingClientRect().top,
      fade: getComputedStyle(header, "::after").maskImage,
    };
  });
  expect(nearEdge.overlap).toBeGreaterThan(0);
  expect(nearEdge.fade).toContain("linear-gradient");
  expect(Math.abs(nearEdge.gap - 34)).toBeLessThan(1);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Detail výsledku" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await body.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  expect(await body.evaluate((el) => el.scrollTop)).toBe(nearEdge.scroll);
});

test("native cancel after focus loss closes only the nested dialog", async ({ page }) => {
  await example(page, "apps/web/tests/ResponsiveDialog.tsx");
  await page.getByRole("button", { name: "Otevřít kartu" }).click();
  const parent = page.getByRole("dialog", { name: "Hodnocení" });
  await parent.getByRole("button", { name: "Změnit obsah" }).click();
  const trigger = parent.getByRole("button", { name: "Detail výsledku" });
  await trigger.click();
  const child = page.getByRole("dialog", { name: "Detail výsledku" });
  await child.evaluate((dialog) => {
    const temporary = document.createElement("button");
    dialog.append(temporary);
    temporary.focus();
    temporary.remove();
  });
  await page.keyboard.press("Escape");
  await expect(child).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("dialog navigation keeps keyboard focus across both layout changes", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 840 });
  await example(page, "apps/web/tests/ResponsiveDialog.tsx", "?navigation");
  const dialog = page.getByRole("dialog", { name: "Událost" });
  const selected = dialog.getByRole("button", { name: "Dopad na výuku", exact: true });
  const trigger = dialog.locator(".responsive-navigation-toggle");
  await selected.focus();
  await page.setViewportSize({ width: 390, height: 600 });
  await expect(trigger).toBeFocused();
  await page.setViewportSize({ width: 1400, height: 840 });
  await expect(selected).toBeFocused();
  const other = dialog.getByRole("button", { name: "Další akce" });
  await other.focus();
  await page.setViewportSize({ width: 320, height: 600 });
  await expect(trigger).toBeVisible();
  await expect(other).toBeFocused();
});

test("long text fields hint at hidden lines without masking the editing caret", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await example(page, "apps/web/tests/ResponsiveFields.tsx", "?text");
  const field = page.getByRole("textbox", { name: "Text pravidel" });
  await expect(field).toHaveAttribute("data-fade-bottom", "");
  await expect(field).not.toHaveCSS("mask-image", "none");
  await field.focus();
  await expect(field).toHaveCSS("mask-image", "none");
  await field.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    el.blur();
  });
  await expect(field).toHaveAttribute("data-fade-top", "");
  await expect(field).not.toHaveAttribute("data-fade-bottom", "");
  await page.getByRole("button", { name: "Zkrátit" }).click();
  await expect(field).not.toHaveAttribute("data-fade-top", "");
  await expect(field).toHaveCSS("mask-image", "none");
});

test("horizontal filters keep scroll hints out of high contrast modes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", contrast: "no-preference" });
  await openControls(page, "/navigation");
  const strip = page.locator(".ui-choice-strip").first();
  await strip.evaluate((el) => {
    el.style.maxWidth = "16rem";
    for (const option of el.querySelectorAll<HTMLElement>(".ui-choice"))
      option.style.minWidth = "12rem";
  });
  const list = strip.locator(".ui-choice-group");
  await expect(list).toHaveAttribute("data-scroll-end", "");
  await expect(list).not.toHaveCSS("mask-image", "none");
  await page.emulateMedia({ contrast: "more" });
  await expect(list).toHaveCSS("mask-image", "none");
  await page.emulateMedia({ contrast: "no-preference" });
  await page.evaluate(() => {
    document.documentElement.dataset.highContrast = "true";
  });
  await expect(list).toHaveCSS("mask-image", "none");
});
