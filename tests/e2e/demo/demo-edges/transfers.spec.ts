import { expect, test } from "@playwright/test";

import { useDemoSchool } from "../school";

useDemoSchool();

test("room matrix previews directed edits, both directions and undo before saving", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1410, height: 840 });
  await page.goto("/app/rooms?evidence=room_distance_models&transferView=relative");
  const matrix = page.locator(".transfer-setup .transfer-matrix");
  const route = (from: string, to: string) =>
    matrix.getByRole("button", { name: new RegExp(`^Z ${from} do ${to},`) });
  await page.getByRole("button", { name: /^Z D201 do D202,/ }).click();
  const forward = route("D201", "D202");
  const reverse = route("D202", "D201");
  await expect(forward).toHaveAttribute("aria-pressed", "true");
  await expect(matrix.getByRole("button", { name: /^Z D201 do D201,/ })).toHaveCount(0);
  await matrix.getByRole("radio", { name: "Střední (5)" }).click();
  await expect(forward).toHaveText("5");
  await expect(reverse).toHaveText("1");
  await matrix.getByText("Úpravy platí i zpět").click();
  await matrix.getByRole("radio", { name: "Náročný (9)" }).click();
  await expect(forward).toHaveText("9");
  await expect(reverse).toHaveText("9");
  await matrix.getByText("Vrátit úpravu").click();
  await expect(forward).toHaveText("5");
  await expect(reverse).toHaveText("1");
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.locator(".transfer-setup-nav .responsive-navigation-toggle")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await reverse.scrollIntoViewIfNeeded();
  await reverse.click();
  await expect(matrix.getByRole("heading", { name: "Z D202 do D201" })).toBeInViewport();
  await expect(matrix).toBeVisible();
  expect(await matrix.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("room wizard keeps plan tools aligned when selecting rooms", async ({ page }) => {
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/rooms?evidence=room_distance_models&transferView=relative");
  await page.getByRole("button", { name: "Nastavit přesuny", exact: true }).click();
  const tools = page.locator(".school-plan-tools");
  const room = page.locator(".school-room-chip").first();
  const clear = tools.getByRole("button", { name: "Zrušit výběr" });
  await expect(room).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1410, 826, 390, 320]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(room).toBeVisible();
    const check = () =>
      tools.evaluate((bar) => {
        const bounds = bar.getBoundingClientRect();
        const buttons = Array.from(bar.querySelectorAll("button"), (b) =>
          b.getBoundingClientRect(),
        );
        const first = buttons[0];
        if (!first) return false;
        return buttons.every(
          (b) =>
            b.left >= bounds.left - 1 &&
            b.right <= bounds.right + 1 &&
            Math.abs(b.top + b.height / 2 - first.top - first.height / 2) < 1,
        );
      });
    await expect.poll(check).toBe(true);
    await room.click();
    await expect(clear).toBeVisible();
    await expect.poll(check).toBe(true);
    await tools.getByRole("button", { name: /Přesunout/ }).click();
    await expect(page.getByRole("dialog", { name: "Umístit učebny" })).toBeVisible();
    await page.keyboard.press("Escape");
    await clear.click();
    await expect(tools.getByRole("button", { name: "Přidat budovu" })).toBeVisible();
  }
});

test("room wizard keeps filtered selection explicit on map and list", async ({ page }) => {
  test.setTimeout(80000);
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/rooms?evidence=room_distance_models&transferView=relative");
  await page.getByRole("button", { name: "Nastavit přesuny", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Najít učebnu" });
  const results = page.locator(".school-plan-results");
  const chips = page.locator(".school-room-chip");
  for (const width of [320, 1410]) {
    await page.setViewportSize({ width, height: 740 });
    await search.fill("D999");
    await expect(results).toContainText("Tomuto výběru neodpovídá žádná učebna");
    await expect(chips).toHaveCount(0);
    await search.fill("pocitacova");
    await expect(chips).toHaveCount(1);
    await expect(chips).toHaveText("D204");
    await chips.click();
    await search.fill("D201");
    await expect(results).toContainText("Vybrané mimo filtr: 1");
    await results.getByRole("button", { name: "Zrušit hledání" }).click();
    await expect(chips).toHaveCount(6);
    await expect(chips.filter({ hasText: "D204" })).toHaveAttribute("aria-pressed", "true");
    await page.locator(".school-plan-tools").getByRole("button", { name: "Zrušit výběr" }).click();
  }
  await page.locator(".transfer-setup-nav").getByText("Seznam", { exact: true }).click();
  await search.fill("D999");
  await expect(results).toContainText("Tomuto výběru neodpovídá žádná učebna");
  await search.fill("pocitacova");
  await expect(page.locator(".school-plan-editor").getByRole("checkbox")).toHaveCount(1);
});

test("room wizard keeps selected rooms beyond the floor preview", async ({ page }) => {
  test.setTimeout(60000);
  const largerFloor = (rooms: { id: string; code: string }[]) => [
    ...rooms,
    ...Array.from({ length: 9 }, (_, i) => ({ ...rooms[0], id: `extra-${i}`, code: `Z10${i}` })),
  ];
  await page.route("**/api/v1/rooms?*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: largerFloor(await response.json()) });
  });
  await page.route("**/api/v1/rooms/buildings/*/layout", async (route) => {
    const response = await route.fetch();
    const layout = await response.json();
    const floor = layout.floors.find((row: { rooms: { code: string }[] }) =>
      row.rooms.some((room) => room.code === "D201"),
    );
    if (floor) floor.rooms = largerFloor(floor.rooms);
    await route.fulfill({ response, json: layout });
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/app/rooms?evidence=room_distance_models&transferView=relative");
  await page.getByRole("button", { name: "Nastavit přesuny", exact: true }).click();
  const chips = page.locator(".school-room-chip");
  await expect(chips).toHaveCount(12);
  await page.getByRole("searchbox", { name: "Najít učebnu" }).fill("Z108");
  await chips.click();
  await page.getByRole("button", { name: "Zrušit hledání" }).click();
  await expect(chips).toHaveCount(13);
  await expect(chips.filter({ hasText: "Z108" })).toHaveAttribute("aria-pressed", "true");
  for (let i = 0; i < 12; i++) await chips.nth(i).click();
  await page.getByRole("button", { name: "Přesunout (13)", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Umístit učebny" });
  await expect(dialog.getByRole("listitem")).toHaveCount(13);
  await expect(dialog.getByText("Z108", { exact: true })).toBeVisible();
  for (const width of [320, 1410]) {
    await page.setViewportSize({ width, height: 740 });
    await expect.poll(() => dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(dialog.getByRole("button", { name: "Umístit vybrané" })).toBeInViewport();
  }
});

test("room wizard reviews both directions and restores an exported draft", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto("/app/rooms?evidence=room_distance_models&transferView=relative");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Nastavit přesuny").click();
  await button("Přidat budovu").click();
  await page.getByRole("textbox", { name: "Název budovy" }).fill("Pavilon B");
  const buildingCode = page.getByRole("textbox", { name: "Kód budovy" });
  await buildingCode.fill("PAV-B");
  await button("Použít v plánu").click();
  await button("Přidat budovu").click();
  const suggested = await buildingCode.inputValue();
  await buildingCode.fill("pav-b");
  await expect(buildingCode).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Kód budovy se nesmí opakovat.")).toBeVisible();
  await buildingCode.fill(suggested);
  await expect(buildingCode).toHaveAttribute("aria-invalid", "false");
  await page.keyboard.press("Escape");
  const floor = page.getByRole("region", { name: "Pavilon B, Přízemí", exact: true });
  await expect(floor).toContainText("Zatím bez učeben");
  for (const code of ["D201", "D202"])
    await page.getByRole("button", { name: new RegExp(`^Učebna ${code}`) }).click();
  await floor.getByRole("button", { name: /Přesunout výběr/ }).click();
  await expect(floor.locator(".school-room-chip")).toHaveCount(2);
  await button("Pokračovat").click();
  const summary = page.locator("summary").filter({ hasText: "Konkrétní změny" });
  await expect(summary).toContainText("(30)");
  await summary.click();
  const search = page.getByRole("searchbox", { name: "Hledat změny podle učebny" });
  await search.fill("Matematika");
  const rows = page.locator(".transfer-setup details .ui-plain-list > li");
  await expect(rows).toHaveCount(10);
  await expect(rows.filter({ hasText: "Z D201 do D203" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "Z D203 do D201" })).toHaveCount(1);
  await search.fill("D999");
  await expect(page.getByText("Pro tuto učebnu nejsou žádné změny.")).toBeVisible();
  await page.setViewportSize({ width: 1410, height: 820 });
  await summary.click();
  const download = page.waitForEvent("download");
  await button("Exportovat rozložení").click();
  const path = await (await download).path();
  await button("Zpět").click();
  await button("Vrátit úpravu").click();
  await expect(floor.locator(".school-room-chip")).toHaveCount(0);
  await button("Další nastavení").click();
  const upload = async () => {
    const chooser = page.waitForEvent("filechooser");
    await button("Načíst rozložení").click();
    return chooser;
  };
  await (await upload()).setFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{"),
  });
  await expect(page.getByRole("dialog", { name: "Další nastavení" })).toContainText(
    "Soubor rozložení není platný",
  );
  await (await upload()).setFiles(path);
  await expect(page.getByRole("dialog", { name: "Další nastavení" })).toBeHidden();
  await expect(floor.locator(".school-room-chip")).toHaveCount(2);
  await expect(floor.locator(".school-room-chip")).toHaveText(["D201", "D202"]);
});
