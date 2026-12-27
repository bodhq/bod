import { expect, test } from "@playwright/test";

for (const width of [320, 400, 1280]) {
  test(`record layout and keyboard actions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/app/dev/ui/records");
    const table = page.locator(".ui-data-table").first();
    await table.waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    for (const scale of [100, 200]) {
      await page.evaluate((size) => {
        const root = document.documentElement;
        root.dataset.corners = "round";
        root.classList.toggle("dark", size === 200);
        root.style.fontSize = `${size}%`;
      }, scale);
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
