import { expect, type Locator, type Page } from "@playwright/test";

export const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function signIn(page: Page, account: { username: string; password: string }) {
  await page.goto("/login");
  await page.getByLabel("Uživatelské jméno").fill(account.username);
  await page.getByLabel("Heslo", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Přihlásit se" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.locator(".app-main .overview")).toBeVisible();
}

export async function openPage(page: Page, target: string) {
  await page.goto(target);
  const main = page.locator(".app-main");
  await expect(main.getByRole("heading", { level: 1 }).first()).toBeAttached();
  await expect(main.locator(".ui-loading, [aria-busy=true]:visible")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

export async function attendanceRoster(page: Page, fixture: { rosterSize?: number }) {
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
  if (!label) throw new Error("Missing attendance checkbox label");
  const checkbox = roster.getByRole("checkbox", { name: label, exact: true });
  return {
    roster,
    checkbox,
    person: roster
      .getByRole("listitem")
      .filter({ has: page.getByRole("checkbox", { name: label, exact: true }) }),
  };
}

export async function roomFinderLayout(page: Page) {
  const trigger = page.getByRole("button", { name: "Najít volnou učebnu", exact: true });
  await expect(trigger).toBeVisible();
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await trigger.click();
    const finder = page.getByRole("dialog", { name: "Najít dostupnou učebnu" });
    const search = finder.getByRole("searchbox", { name: "Název nebo kód učebny" });
    await search.fill("D201");
    const submit = finder.getByRole("button", { name: "Najít učebnu", exact: true });
    await expect(submit).toBeInViewport({ ratio: 1 });
    const frame = (dialog: Locator) =>
      dialog.evaluate(async (node) => {
        await new Promise(requestAnimationFrame);
        await Promise.allSettled(node.getAnimations().map((animation) => animation.finished));
        const el = node as HTMLElement;
        return [el.offsetTop, el.offsetHeight, el.offsetWidth] as const;
      });
    const initial = await frame(finder);
    await submit.click();
    const results = page.getByRole("dialog", { name: "Výsledky hledání" });
    const adjust = results.getByRole("button", { name: "Upravit hledání" });
    await expect(adjust).toBeVisible();
    await expect(adjust).toBeInViewport({ ratio: 1 });
    const [top, height, resultWidth] = await frame(results);
    expect(resultWidth).toBe(initial[2]);
    expect(Math.abs(top * 2 + height - 760)).toBeLessThanOrEqual(2);
    expect(top).toBeGreaterThan(0);
    await adjust.click();
    await expect(search).toHaveValue("D201");
    await expect.poll(() => frame(finder)).toEqual(initial);
    await page.keyboard.press("Escape");
    await expect(finder).toBeHidden();
    await expect(trigger).toBeFocused();
  }
  await page.setViewportSize({ width: 1440, height: 1050 });
}
