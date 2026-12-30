import { expect, test } from "@playwright/test";

import { example } from "../support/visual-example";

test.use({ timezoneId: "Europe/Prague" });
test.beforeEach(async ({ page }) => {
  await example(page, "apps/web/tests/VisualWorkspace.tsx");
  await page.locator(".overview-day").waitFor({ timeout: 8000 });
  await page.evaluate(() => document.fonts.ready);
});

test("form library preserves title, filters and list order on entry", async ({ page }) => {
  await example(page, "apps/web/tests/VisualWorkspace.tsx", "?forms-loading");
  await expect(page.locator(".form-library .form-document")).toHaveCount(3);
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const title = page.locator(".panel-header[data-variant=page]").first();
    const search = page.locator('input[type="search"]').first();
    await expect(title).toContainText("Formuláře");
    await expect(search).toBeDisabled();
    const edges = await Promise.all(
      [title, search, page.locator(".form-library")].map((locator) =>
        locator.evaluate((element) => element.getBoundingClientRect().top),
      ),
    );
    expect(edges).toEqual([...edges].sort((a, b) => a - b));
    expect(new Set(edges).size).toBe(3);
  }
});

test("overview displays the next break, lessons and room in reading order", async ({ page }) => {
  await expect(page.locator("[data-labels]")).toHaveAttribute(
    "data-labels",
    JSON.stringify(["Uzamčený", "Selected plan", "MŠMT"]),
  );
  const overview = page.locator(".overview-day");
  await expect(overview.locator(".overview-day-caption")).toContainText(/08:45.*10/);
  await expect(overview.locator(".overview-schedule")).toContainText(
    /Matematika.*204.*Fyzika.*A12/s,
  );
  await expect(overview.locator(".overview-room").first()).toContainText("204");
});
test("palette preserves the search focus and nested return path", async ({ page }) => {
  await page.getByRole("button", { name: "Paleta" }).click();
  const input = page.locator(".ui-command-search input");
  await expect(input).toBeFocused();
  await page.locator(".ui-command-item").first().click();
  await expect(input).toBeFocused();
  await expect(page.locator(".ui-command-back")).toBeVisible();
  await input.fill("Zv");
  await input.press("Backspace");
  await expect(page.locator(".ui-command-back")).toBeVisible();
  await input.fill("");
  await input.press("ArrowLeft");
  await expect(page.locator(".ui-command-back")).toBeHidden();
  await input.fill("zvoneni");
  await expect(page.locator(".ui-command-item")).toContainText("Zvonění");
});
test("viewer returns focus after Escape", async ({ page }) => {
  const trigger = page.getByRole("button", { name: "Náhled" });
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Matematika");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
test("theme options, status semantics and conversation placeholder geometry", async ({ page }) => {
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const radios = page.getByRole("radio");
    await expect(radios).toHaveCount(3);
    for (const radio of await radios.all()) await expect(radio).toHaveAccessibleName(/.+/);
    const geometry = await radios.evaluateAll((items) =>
      items.map((item) => {
        const box = item.closest("label")?.getBoundingClientRect();
        if (!box) throw new Error("Missing theme label");
        return box.toJSON();
      }),
    );
    expect(new Set(geometry.map((row) => row.top)).size).toBe(1);
    expect(new Set(geometry.map((row) => row.height)).size).toBe(1);
    // zbytek po deleni tremi se v prohlizeci rozdeli mezi sloupce
    const widths = geometry.map((row) => row.width);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.1);
  }
  for (const [tone, icon] of Object.entries({
    success: "check",
    info: "info",
    danger: "alert",
    warning: "alert",
    neutral: "tag",
  })) {
    const badge = page.locator(`main > .ui-badge[data-tone="${tone}"]`);
    await expect(badge).toHaveText(tone);
    await expect(badge.locator("svg")).toHaveAttribute("class", new RegExp(icon));
  }
  for (const density of ["compact", "standard", "relaxed"]) {
    const target = density === "relaxed" ? 48 : 44;
    const sizes = await page.locator(".communication-pending-row").evaluate((row, value) => {
      document.documentElement.dataset.density = value;
      return [
        row.getBoundingClientRect().height,
        row.firstElementChild?.getBoundingClientRect().height,
      ];
    }, density);
    expect(sizes).toEqual([target + 24, target]);
  }
});

test("pointer hotspots and native scrollbar preferences", async ({ page }) => {
  await page.evaluate(() => {
    document.documentElement.dataset.cursor = "bod";
  });
  await page.waitForFunction(
    () => document.documentElement.style.getPropertyValue("--cursor-move-value"),
    undefined,
    { timeout: 4000 },
  );
  const probe = await page.evaluate(async () => {
    const root = document.documentElement;
    const names = [
      "arrow",
      "link",
      "zoom",
      "text",
      "grab",
      "grabbing",
      "move",
      "progress",
      "blocked",
    ];
    const sizes = [];
    for (const name of names) {
      const image = root.style.getPropertyValue(`--cursor-${name}-image`);
      const value = root.style.getPropertyValue(`--cursor-${name}-value`);
      const hot = value.match(/\) (\d+) (\d+)/);
      const rasters = [];
      for (const match of image.matchAll(/data:image\/png;base64,[A-Za-z0-9+/=]+/g)) {
        const bitmap = new Image();
        bitmap.src = match[0];
        await bitmap.decode();
        rasters.push([bitmap.width, bitmap.height]);
      }
      sizes.push({ name, hot: hot?.slice(1).map(Number), rasters });
    }
    const scrollbar = [];
    for (const high of ["false", "true"]) {
      root.dataset.highContrast = high;
      const style = getComputedStyle(root);
      scrollbar.push([
        style.getPropertyValue("scrollbar-width"),
        style.getPropertyValue("scrollbar-color"),
      ]);
    }
    return { sizes, scrollbar };
  });
  for (const { name, hot, rasters } of probe.sizes) {
    expect(hot, name).toEqual(
      name === "arrow" ? [2, 2] : name === "link" ? [8, 3] : name === "zoom" ? [9, 9] : [11, 11],
    );
    expect(rasters[0], name).toEqual([22, 22]);
    if (rasters.length > 1) expect(rasters[1], name).toEqual([44, 44]);
  }
  for (const [width] of probe.scrollbar) expect(["auto", ""]).toContain(width);
  expect(["auto", ""]).toContain(probe.scrollbar[1]?.[1]);
});

test("cursor follows a drag across controls and recovers after interruptions", async ({ page }) => {
  await example(page, "apps/web/tests/VisualWorkspace.tsx", "?cursor-test");
  const source = page.getByText("Zdroj", { exact: true });
  await source.waitFor();
  await page.waitForSelector("html[data-cursors-ready]");
  await page.evaluate(() => {
    document.documentElement.dataset.cursor = "bod";
  });
  const field = page.getByLabel("Text", { exact: true });
  const busy = page.getByText("Čekání", { exact: true });
  const blocked = page.getByText("Zákaz", { exact: true });
  const target = page.getByText("Cíl", { exact: true });
  async function check(node: typeof source, state: string) {
    await expect
      .poll(() =>
        node.evaluate((el) => {
          const css = getComputedStyle(el).cursor;
          return [css.includes("data:image/png"), css.split(",").at(-1)?.trim()];
        }),
      )
      .toEqual([true, state]);
  }
  await check(source, "grab");
  await check(field, "text");
  await check(busy, "progress");
  await check(blocked, "pointer");
  for (const end of [
    "Escape",
    "blur",
    "pointercancel",
    "lostpointercapture",
    "pointermove",
    "pagehide",
    "drop",
  ]) {
    await source.hover();
    await source.evaluate((el) =>
      el.addEventListener(
        "pointerdown",
        (e) => {
          el.dataset.id = String((e as PointerEvent).pointerId);
        },
        { once: true },
      ),
    );
    await page.mouse.down();
    await field.hover();
    await check(field, "grabbing");
    await blocked.hover();
    await check(blocked, "not-allowed");
    await busy.hover();
    await check(busy, "grabbing");
    await target.hover();
    await check(target, "grabbing");
    if (end === "Escape") await page.keyboard.press(end);
    else if (end !== "drop")
      await source.evaluate((el, type) => {
        window.dispatchEvent(
          new PointerEvent(type, {
            pointerId: Number(el.dataset.id),
            pointerType: "mouse",
            buttons: 0,
          }),
        );
      }, end);
    if (end !== "drop") await check(target, "pointer");
    await page.mouse.up();
    await check(field, "text");
    await expect(page.locator(".ui-drag-preview")).toHaveCount(0);
  }
  await expect(page.getByText("Hotovo", { exact: true })).toBeVisible();
  for (const mode of ["system", "contrast", "bod"]) {
    await page.evaluate((mode) => {
      const root = document.documentElement;
      root.dataset.cursor = mode === "system" ? "system" : "bod";
      root.dataset.highContrast = String(mode === "contrast");
    }, mode);
    expect(
      await field.evaluate((el) => getComputedStyle(el).cursor.includes("data:image/png")),
    ).toBe(mode === "bod");
  }
});

test("cursor palette stays complete when decoding fails or themes change rapidly", async ({
  page,
}) => {
  await page.waitForSelector("html[data-cursors-ready]");
  const result = await page.evaluate(async () => {
    const root = document.documentElement;
    root.dataset.cursor = "bod";
    const snapshot = () =>
      Array.from(root.style)
        .filter((k) => k.startsWith("--cursor-") && k.endsWith("-image"))
        .map((k) => root.style.getPropertyValue(k));
    const previous = snapshot();
    const decode = HTMLImageElement.prototype.decode;
    const tick = () => new Promise(requestAnimationFrame);
    const accent = root.dataset.accent === "pink" ? "cyan" : "pink";
    let failed = false;
    try {
      HTMLImageElement.prototype.decode = function () {
        if (!failed && this.src.startsWith("data:image/png")) {
          failed = true;
          return Promise.reject(new Error("test"));
        }
        return decode.call(this);
      };
      root.dataset.accent = accent;
      await tick();
      await tick();
      const intact = snapshot().every((v, i) => previous[i] === v);
      HTMLImageElement.prototype.decode = decode;
      root.dataset.accent = "purple";
      await Promise.resolve();
      root.dataset.accent = accent;
      for (let i = 0; i < 60 && snapshot()[0] === previous[0]; i++) await tick();
      return { failed, intact, updated: snapshot().filter((v, i) => v !== previous[i]).length };
    } finally {
      HTMLImageElement.prototype.decode = decode;
    }
  });
  expect(result).toEqual({ failed: true, intact: true, updated: 9 });
});
