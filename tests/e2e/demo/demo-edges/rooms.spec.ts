import { expect, test } from "@playwright/test";

import { useDemoSchool } from "../school";

useDemoSchool();

test("room directory keeps filters usable with enlarged text and restores the building context", async ({
  page,
}) => {
  test.setTimeout(80000);
  await page.goto("/app/rooms?evidence=rooms");
  const search = page.getByRole("searchbox", { name: "Najít učebnu" });
  await expect(search).toBeVisible({ timeout: 18000 });
  const create = page.getByRole("button", { name: "Nová učebna" });
  const filters = page.getByRole("button", { name: "Typ a kapacita" });
  for (const width of [1280, 400, 320]) {
    await page.setViewportSize({ width, height: 820 });
    for (const font of [16, 32]) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = `${size}px`;
      }, font);
      await expect
        .poll(() =>
          create.evaluate((el) => {
            const menu = el.nextElementSibling;
            return (
              menu && el.getBoundingClientRect().height === menu.getBoundingClientRect().height
            );
          }),
        )
        .toBeTruthy();
      await expect
        .poll(() => search.evaluate((el) => el.getBoundingClientRect().width >= 130))
        .toBeTruthy();
      await expect
        .poll(() =>
          page.locator(".room-filter-bar").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        )
        .toBeTruthy();
    }
  }
  await search.fill("D201");
  await filters.click();
  const capacity = page.getByRole("spinbutton", { name: "Kapacita alespoň" });
  await capacity.fill("20");
  await filters.click();
  await expect(capacity).toBeHidden();
  await expect(page.getByText("Kapacita alespoň 20")).toBeVisible();
  await page.getByRole("button", { name: "Zrušit typ a kapacitu" }).click();
  await expect(search).toHaveValue("D201");
  await expect(search).toBeFocused();
  await filters.click();
  await expect(capacity).toHaveValue("");
  await page.goto("/app/rooms?evidence=buildings");
  await page
    .locator(".room-directory")
    .getByRole("button", { name: /^D201\b/ })
    .click({ timeout: 15000 });
  const detail = page.getByRole("dialog", { name: /D201.*Matematika/ });
  await expect(detail.getByRole("button", { name: "Ověřit dostupnost" })).toBeVisible({
    timeout: 12000,
  });
  await expect(detail.getByText("Hlavní budova, První patro")).toBeVisible();
  await detail.getByRole("button", { name: "Zpět na budovy" }).click();
  await expect(detail).toBeHidden();
  await expect(
    page.locator(".room-directory").getByRole("button", { name: /^D201\b/ }),
  ).toBeVisible();
});

test("room finder preserves the search across results, room detail and return", async ({
  page,
}) => {
  test.setTimeout(80000);
  await page.setViewportSize({ width: 400, height: 820 });
  await page.goto("/app/rooms?evidence=rooms");
  await page.getByRole("button", { name: "Najít volnou učebnu" }).click({ timeout: 18000 });
  const finder = page.getByRole("dialog", { name: "Najít dostupnou učebnu" });
  const code = finder.getByRole("searchbox", { name: "Název nebo kód učebny" });
  await code.fill("D201");
  const period = finder.getByRole("button", { name: /^Termín:/ });
  await period.click();
  await page.getByRole("button", { name: "Odteď 90 min" }).click();
  await page.getByRole("button", { name: "Potvrdit termín" }).click();
  const interval = await period.innerText();
  await finder.getByText("Pouze ověřeně dostupné učebny").click();
  await finder.getByRole("button", { name: "Najít učebnu" }).click();
  const results = page.getByRole("dialog", { name: "Výsledky hledání" });
  const adjust = results.locator(".dialog-footer").getByRole("button", { name: "Upravit hledání" });
  await expect(adjust).toBeInViewport();
  await results.getByRole("button", { name: /^D201 Matematika/ }).click({ timeout: 15000 });
  const detail = page.getByRole("dialog", { name: /D201.*Matematika/ });
  await expect(detail.getByRole("button", { name: /^Termín:/ })).toHaveText(interval);
  await page.getByRole("button", { name: "Zpět na výsledky" }).click();
  await expect(adjust).toBeInViewport();
  await adjust.click();
  await expect(code).toHaveValue("D201");
  await expect(
    finder.getByRole("checkbox", { name: "Pouze ověřeně dostupné učebny" }),
  ).not.toBeChecked();
});

test("building directory aligns floors, searches rooms and scopes floor actions", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.route("**/api/v1/rooms/buildings?*", async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    await route.fulfill({
      response,
      json: [
        ...rows,
        { ...rows[0], id: "second-building", code: "Z", name: "Vedlejší budova", address: null },
      ],
    });
  });
  await page.goto("/app/rooms?evidence=buildings");
  const buildings = page.locator(".campus-building");
  const main = buildings.filter({ hasText: "Hlavní budova" });
  await expect(main).toBeVisible({ timeout: 18000 });
  const other = buildings.filter({ hasText: "Vedlejší budova" });
  await expect(other.getByText("Do této budovy přidejte první patro.")).toBeVisible();
  for (const width of [1410, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    for (const font of [16, 32]) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = `${size}px`;
      }, font);
      await expect
        .poll(() =>
          main.evaluate((el) => {
            const title = el.querySelector("h2");
            const floor = el.querySelector(".campus-level-heading");
            return (
              !!title &&
              !!floor &&
              Math.abs(title.getBoundingClientRect().left - floor.getBoundingClientRect().left) <
                1 &&
              el.scrollWidth <= el.clientWidth + 1
            );
          }),
        )
        .toBeTruthy();
    }
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "16px";
  });
  await other.getByRole("button", { name: "Přidat patro" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  const search = page.getByRole("searchbox", { name: "Budova, patro, učebna" });
  await search.fill("pocitacova");
  await expect(other).toBeHidden();
  await expect(main.locator(".room-directory button")).toHaveCount(1);
  await expect(
    main.locator(".room-directory").getByRole("button", { name: /^D204\b/ }),
  ).toBeVisible();
  await search.fill("zxy987");
  await expect(buildings).toHaveCount(0);
});

test("room booking checks the finder interval before accepting a reservation", async ({ page }) => {
  test.setTimeout(80000);
  const resource = "00000000-0000-4000-8000-000000000001";
  let room: { id: string };
  let start = "";
  let end = "";
  let submitted: unknown;
  await page.route("**/api/v1/reservations", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    submitted = route.request().postDataJSON();
    await route.fulfill({ json: { id: resource } });
  });
  await page.route("**/api/v1/rooms/availability?*", async (route) => {
    if (!room) [room] = await (await route.fetch()).json();
    const params = new URL(route.request().url()).searchParams;
    start ||= params.get("starts_at") ?? "";
    end ||= params.get("ends_at") ?? "";
    await route.fulfill({ json: [{ ...room, status: "available", reasons: [] }] });
  });
  await page.route("**/api/v1/reservations/resources?*", (route) =>
    route.fulfill({
      json: [
        {
          id: resource,
          kind: "room",
          name: "D201 – Matematika",
          room_id: room.id,
          is_active: true,
          capacity: 1,
        },
      ],
    }),
  );
  let verified = false;
  await page.route("**/api/v1/reservations/resources/*/availability?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({
      json: {
        resource_id: resource,
        starts_at: params.get("starts_at"),
        ends_at: params.get("ends_at"),
        available: true,
        verified,
        reasons: [],
        requested_quantity: 1,
        available_quantity: 1,
      },
    });
  });
  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto("/app/rooms?evidence=rooms");
  await page.getByRole("button", { name: "Najít volnou učebnu" }).click({ timeout: 18000 });
  page.setDefaultTimeout(10000);
  const finder = page.getByRole("dialog", { name: "Najít dostupnou učebnu" });
  await finder.getByRole("searchbox", { name: "Název nebo kód učebny" }).fill("D201");
  await page.getByRole("button", { name: /^Termín:/ }).click();
  await page.getByRole("button", { name: "Odteď 90 min" }).click();
  await page.getByRole("button", { name: "Potvrdit termín" }).click();
  await page.getByText("Pouze ověřeně dostupné učebny").click();
  await page.getByRole("button", { name: "Najít učebnu" }).click();
  await page
    .getByRole("dialog", { name: "Výsledky hledání" })
    .getByRole("button", { name: /^D201 Matematika/ })
    .click();
  await page
    .getByRole("dialog", { name: /D201.*Matematika/ })
    .getByRole("button", { name: "Rezervovat", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: /Rezervovat D201/ });
  await dialog.getByLabel("Účel rezervace").fill(" Konzultace ");
  const save = dialog.getByRole("button", { name: "Rezervovat tento termín" });
  await expect(dialog.getByText("Dostupnost není plně ověřena")).toBeVisible();
  await expect(dialog.getByText("Učebna je volná")).toHaveCount(0);
  await expect(save).toBeDisabled();
  verified = true;
  await dialog.getByRole("radio", { name: "45 minut" }).click();
  await expect(save).toBeEnabled();
  await dialog.getByRole("radio", { name: "90 minut" }).click();
  await expect(save).toBeEnabled();
  for (const width of [1410, 320]) {
    await page.setViewportSize({ width, height: 730 });
    await expect(save).toBeInViewport();
    await expect
      .poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
  }
  await save.click();
  await expect
    .poll(() => submitted)
    .toMatchObject({
      resource_id: resource,
      quantity: 1,
      purpose: "Konzultace",
      starts_at: start,
      ends_at: end,
    });
  expect(Date.parse(end) - Date.parse(start)).toBe(90 * 60000);
  await expect(dialog).toBeHidden();
  await page.unrouteAll({ behavior: "wait" });
});

test("room types remain accessible after the create action", async ({ page }) => {
  await page.goto("/app/rooms");
  const bar = page.locator(".room-filter-bar");
  const menu = bar.getByRole("button", { name: "Správa učeben", exact: true });
  const create = bar.locator("[data-create]");
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await expect(menu).toBeVisible();
    await expect(create).toBeVisible();
    const bounds = await menu.boundingBox();
    const button = await create.boundingBox();
    if (!bounds || !button) throw new Error("Missing room actions");
    expect(bounds.x).toBeGreaterThanOrEqual(button.x + button.width - 1);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await menu.click();
    await page.getByText("Typy učeben", { exact: true }).first().click();
    const dialog = page.getByRole("dialog").filter({ hasText: "Typy učeben" }).first();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
});
