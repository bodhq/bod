import { expect, test } from "@playwright/test";

import { example } from "./visual-example";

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
    expect(sizes).toEqual([target, target - 12]);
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
