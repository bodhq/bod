const { expect } = require("@playwright/test");

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function signIn(page, account) {
  await page.goto("/login");
  await page.getByLabel("Uživatelské jméno").fill(account.username);
  await page.getByLabel("Heslo", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Přihlásit se" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.locator(".app-main .overview")).toBeVisible();
}

async function openPage(page, target) {
  await page.goto(target);
  const main = page.locator(".app-main");
  await expect(main.getByRole("heading", { level: 1 }).first()).toBeAttached();
  await expect(main.locator(".ui-loading, [aria-busy=true]:visible")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

async function attendanceRoster(page, fixture) {
  const size = fixture.rosterSize ?? 30;
  expect(size).toBeGreaterThanOrEqual(30);
  const roster = page.getByRole("region", { name: "Docházka hodiny" });
  await expect(roster.getByRole("listitem")).toHaveCount(size);
  const row = roster
    .getByRole("listitem")
    .filter({
      has: page.getByRole("checkbox", { name: /^Chybí: /, checked: false, disabled: false }),
    })
    .first();
  const label = await row.getByRole("checkbox").getAttribute("aria-label");
  const checkbox = roster.getByRole("checkbox", { name: label, exact: true });
  return {
    roster,
    checkbox,
    person: roster
      .getByRole("listitem")
      .filter({ has: page.getByRole("checkbox", { name: label, exact: true }) }),
  };
}

module.exports = { signIn, openPage, attendanceRoster, wcagTags };
