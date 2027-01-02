import { expect, test } from "@playwright/test";

import { useDemoSchool } from "../school";

useDemoSchool();

test("overview widget settings keep the selected controls inside the dialog", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "Přizpůsobit" }).click({ timeout: 20000 });
  const dialog = page.getByRole("dialog", { name: "Upravit přehled" });
  const rows = dialog.locator(".overview-widget-settings");
  const first = rows.first().locator("summary");
  await expect(first).toBeVisible();
  await expect(dialog.locator(".overview-widget-editor:visible")).toHaveCount(0);
  await first.focus();
  await page.keyboard.press("Enter");
  const editor = rows.first().locator(".overview-widget-editor");
  await expect(editor).toBeVisible();
  for (const width of [1410, 320, 768]) {
    await page.setViewportSize({ width, height: 680 });
    await expect
      .poll(() =>
        editor.evaluate((element) => {
          const box = element.closest("dialog")?.getBoundingClientRect();
          if (!box) return false;
          return [...element.querySelectorAll("button, label")].every((control) => {
            const rect = control.getBoundingClientRect();
            return !rect.width || (rect.left >= box.left && rect.right <= box.right);
          });
        }),
      )
      .toBe(true);
  }
  await first.click();
  await expect(editor).toBeHidden();
  await dialog.getByRole("button", { name: "Hotovo" }).click();
  await expect(dialog).toBeHidden();
});

test("overview widget order and format survive reload and keyboard focus follows edits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/app");
  const open = page.getByRole("button", { name: "Přizpůsobit" });
  await open.click({ timeout: 20000 });
  const dialog = page.getByRole("dialog", { name: "Upravit přehled" });
  const rows = dialog.locator(".overview-widget-settings");
  const initial = await rows.count();
  const first = rows.first().locator("summary strong");
  const title = await first.innerText();
  await rows.first().locator("summary").click();
  const format = rows.first().getByRole("radiogroup", { name: "Zobrazení" });
  const option = format.getByRole("radio", { checked: false }).first();
  const name = await option.getAttribute("aria-label");
  await option.focus();
  await page.keyboard.press("Space");
  await rows
    .first()
    .getByRole("button", { name: /Posunout níž/ })
    .click();
  const moved = rows.nth(1).locator("summary");
  await expect(moved).toBeFocused();
  await expect(moved).toBeInViewport();
  await expect(moved.locator("strong")).toHaveText(title);
  await dialog.getByRole("combobox", { name: "Přidat widget" }).click();
  await page.getByRole("option").last().click();
  await expect(rows).toHaveCount(initial + 1);
  await expect(rows.last().locator("summary")).toBeFocused();
  await expect(rows.last().locator(".overview-widget-editor")).toBeVisible();
  await rows
    .last()
    .getByRole("button", { name: /Odebrat widget/ })
    .click();
  await expect(rows).toHaveCount(initial);
  await expect(rows.last().locator("summary")).toBeFocused();
  await dialog.getByRole("button", { name: "Hotovo" }).click();
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.reload();
  await open.click();
  await expect(moved.locator("strong")).toHaveText(title);
  await moved.click();
  await expect(
    rows
      .nth(1)
      .getByRole("radiogroup", { name: "Zobrazení" })
      .getByRole("radio", { checked: true }),
  ).toHaveAttribute("aria-label", name ?? "");
});
