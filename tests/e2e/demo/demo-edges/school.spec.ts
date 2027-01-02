import { expect, test } from "@playwright/test";

import { useDemoSchool } from "../school";

useDemoSchool();

test("school import reviews changes before confirming and preserves data on return", async ({
  page,
}) => {
  const plan = {
    id: "demo-plan",
    revision: "demo-revision",
    status: "preview",
    can_confirm: true,
    expires_at: new Date(Date.now() + 3600000).toISOString(),
    total_rows: 1,
    create_account_count: 0,
    issues: [],
    identity_updates: [
      {
        section: "students",
        row: 0,
        user_id: "demo-user",
        before_first_name: "Eva",
        before_last_name: "Malá",
        after_first_name: "Eva",
        after_last_name: "Velká",
      },
    ],
  };
  let confirmed = 0;
  await page.route("**/school/imports**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/confirm")) {
      confirmed++;
      return route.fulfill({ json: { plan_id: plan.id, status: "completed", rows: [] } });
    }
    if (path.endsWith("/result"))
      return route.fulfill({
        json: {
          plan_id: plan.id,
          status: "completed",
          total_rows: 1,
          offset: 0,
          limit: 20,
          rows: [
            {
              row: 0,
              user_id: "demo-user",
              external_id: "test-01",
              created_account: false,
              credential_issuance_required: false,
              class_enrollment_id: null,
            },
          ],
        },
      });
    return route.fulfill({ json: plan });
  });
  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto("/app/school");
  await page.getByRole("button", { name: "Přidat žáky" }).click();
  await page.getByText("Importovat žáky a rodiče", { exact: true }).first().click();
  const dialog = page.getByRole("dialog").last();
  const input = dialog.getByRole("textbox", { name: "Data včetně hlavičky" });
  const preview = dialog.getByRole("button", { name: "Zkontrolovat na serveru" });
  await input.fill("a;a");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(preview).toBeDisabled();
  const csv = "external_id;username;first_name;last_name\ntest-01;demo;Eva;Velká";
  await input.fill(csv);
  await expect(dialog.getByText("Přiřazené sloupce 4 z 4")).toBeAttached();
  await preview.click();
  const names = dialog.getByRole("table", { name: "Změny jmen účtů" });
  await expect(names).toContainText("Eva Malá");
  await expect(names).toContainText("Eva Velká");
  const confirm = dialog.getByRole("button", { name: "Potvrdit import" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("button", { name: "Upravit data" }).click();
  await expect(input).toHaveValue(csv);
  await page.setViewportSize({ width: 1410, height: 820 });
  await preview.click();
  await expect(names).toBeVisible();
  expect(confirmed).toBe(0);
  await dialog.getByRole("checkbox", { name: /Zkontroloval/ }).check();
  await confirm.click();
  await expect(dialog.getByText("test-01", { exact: true })).toBeVisible();
  expect(confirmed).toBe(1);
  await dialog.getByRole("button", { name: "Dokončit" }).click();
  await expect(dialog).toHaveCount(0);
});

test("school typography and subnavigation survive direct links and narrow layouts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/school?evidence=teaching_groups");
  const selected = page.getByRole("heading", { name: "1.A", exact: true }).first();
  await expect(selected).toBeVisible();
  const titleSize = await selected.evaluate((e) => getComputedStyle(e).fontSize);
  const table = page.locator(".ui-data-table:visible").first();
  await expect(table).toBeVisible();
  expect(await table.evaluate((e) => getComputedStyle(e, "::after").boxShadow)).toContain("inset");
  const sub = page.locator('.ui-sub-navigation [aria-current="page"]');
  await expect(sub).toHaveText("Skupiny");
  const primary = page.locator('.module-topbar .nav-link[aria-current="page"]').first();
  for (const key of ["font-size", "background-color"]) {
    await expect(sub).toHaveCSS(
      key,
      await primary.evaluate((e, k) => getComputedStyle(e).getPropertyValue(k), key),
    );
  }
  await page.getByRole("link", { name: "Dělení tříd" }).click();
  await expect(sub).toHaveText("Dělení tříd");
  await page.goto("/app/school");
  await page
    .getByRole("button", { name: /Otevřít třídu 1.A/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".dialog-title")).toHaveCSS("font-size", titleSize);
  const toolbar = dialog
    .locator(".ui-panel-toolbar")
    .filter({ has: page.getByRole("searchbox", { name: "Najít žáka" }) });
  await expect(toolbar.locator(":scope > .ui-field")).toHaveCount(4);
  await expect(toolbar.getByRole("button", { name: "Přidat žáky do třídy" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto("/app/school?evidence=parent_students");
  await page
    .getByRole("button", { name: /Rodiče a kontakty/ })
    .first()
    .click();
  await page.getByText("Všechny osoby", { exact: true }).filter({ visible: true }).first().click();
  await expect(page.getByRole("button", { name: /Všechny osoby/ }).first()).toBeVisible();
});

test("school administration aligns headings and keeps institution choices when needed", async ({
  page,
}) => {
  const institution = {
    id: "b",
    name: "První stupeň",
    activity_codes: ["ZS"],
    izo: "123456789",
    kind: "ZŠ",
    organization_id: "a",
  };
  const institutions = [institution];
  await page.route("**/api/v1/auth/me", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), permissions: ["registry.manage"] },
    });
  });
  await page.route("**/api/v1/registry/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    await route.fulfill({
      json: path.endsWith("/organizations")
        ? [{ id: "a", name: "Základní škola BOD", red_izo: "123456789", founder: "Město Brno" }]
        : path.endsWith("/institutions")
          ? institutions
          : [],
    });
  });
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/school?schoolArea=administration&adminSection=profile");
  const heading = (name: string) => page.getByRole("heading", { name, exact: true });
  await expect(heading(institution.name)).toBeVisible();
  const axis = (name: string) => heading(name).evaluate((e) => e.getBoundingClientRect().x);
  expect(
    Math.abs((await axis(institution.name)) - (await axis("Základní škola BOD"))),
  ).toBeLessThan(1);
  const picker = page.getByRole("combobox", { name: "Škola nebo zařízení" });
  await expect(picker).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByRole("button", { name: "Upravit školu nebo zařízení" }).click();
  const izo = page.getByLabel("IZO", { exact: true });
  const codes = page.getByLabel("Kódy činností");
  await izo.fill("12");
  await codes.fill("ZS\nZS");
  await expect(page.getByText("Zadejte přesně 9 číslic.")).toBeVisible();
  await expect(page.getByText("Každý kód uveďte jen jednou.")).toBeVisible();
  await page.getByLabel("Důvod změny").fill("Oprava údajů");
  const save = page.getByRole("button", { name: "Uložit", exact: true });
  await expect(save).toBeDisabled();
  await izo.fill("123456780");
  await codes.fill("ZS");
  await expect(save).toBeEnabled();
  institutions.push({ ...institution, id: "c", name: "Druhý stupeň", izo: "123456781" });
  await page.reload();
  await picker.click();
  await page.getByRole("option", { name: "Druhý stupeň" }).click();
  await expect(heading("Druhý stupeň")).toBeVisible();
});

test("school administration handles an empty registry and restricted access", async ({ page }) => {
  let permission = "registry.manage";
  let organizationQueries = 0;
  await page.route("**/api/v1/auth/me", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), permissions: [permission] },
    });
  });
  await page.route("**/api/v1/registry/**", async (route) => {
    if (new URL(route.request().url()).pathname.endsWith("/organizations")) organizationQueries++;
    await route.fulfill({ json: [] });
  });
  const url = "/app/school?schoolArea=administration&adminSection=profile";
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(url);
  await expect(page.getByText("Nejprve přidejte organizaci")).toBeVisible();
  const add = page.getByRole("button", { name: "Přidat organizaci" });
  await add.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  permission = "incidents.manage";
  organizationQueries = 0;
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Kniha úrazů" })).toBeVisible();
  await expect(add).toHaveCount(0);
  expect(organizationQueries).toBe(0);
});

test("school administration scopes records and editors on mobile and desktop", async ({ page }) => {
  test.setTimeout(80000);
  let approval: unknown;
  const organizations = [{ id: "a", name: "Škola A" }];
  await page.route("**/api/v1/auth/me", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), permissions: ["registry.manage", "incidents.manage"] },
    });
  });
  await page.route("**/api/v1/incidents?*", async (route) => {
    const employee = new URL(route.request().url()).searchParams.get("person_kind") === "employee";
    await route.fulfill({
      json: [
        {
          id: "i",
          person_id: "p",
          occurred_at: "2026-01-10T12:56:00Z",
          location: employee ? "Sborovna" : "Tělocvična",
          report_assessment: "undetermined",
        },
      ],
    });
  });
  await page.route("**/api/v1/registry/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/documents/d/approval")) {
      approval = route.request().postDataJSON();
      await route.fulfill({ json: {} });
      return;
    }
    const org = url.searchParams.get("organization_id");
    const id = url.searchParams.get("institution_id");
    const data: Record<string, unknown[]> = {
      organizations,
      "study-events": [
        {
          id: "event",
          event_type: "started",
          effective_on: "2026-09-01",
          student_id: "student",
          institution_id: id,
          superseded: false,
        },
      ],
      institutions: [{ id: `school-${org}`, name: `Zařízení ${org}`, organization_id: org }],
      documents: [
        {
          id: "d",
          revision: 3,
          approval_id: approval ? "approval" : null,
          title: `Školní řád ${id}`,
          document_type: "Řád",
          version_label: "2026",
          valid_from: "2026-09-01",
          source_reference: "Spis 24/2026",
        },
      ],
      obligations: [
        {
          id: "o",
          title: "Kontrola školního řádu",
          code: "K26",
          period_from: "2026-09-01",
          period_to: "2027-09-01",
          deadline: "2026-12-30",
          status: "in_progress",
          source_reference: "Spis 24/2026",
        },
      ],
    };
    await route.fulfill({ json: data[url.pathname.split("/").pop() ?? ""] ?? [] });
  });
  const open = (section: string) =>
    page.goto(`/app/school?schoolArea=administration&adminSection=${section}`);
  for (const [section, status, action] of [
    ["documents", "Bez zaznamenaného schválení", "Přidat dokument"],
    ["obligations", "Probíhá", "Přidat povinnost"],
    ["incidents", "Zatím neposouzeno", "Zaznamenat úraz"],
    ["history", "", ""],
  ] as const) {
    await open(section);
    await expect(page.locator("main .panel-header[data-variant=page]")).toBeVisible({
      timeout: 15000,
    });
    if (section !== "incidents") await expect(page.getByText("Škola A · Zařízení a")).toBeVisible();
    if (status) await expect(page.locator("main .ui-record-row h3 .ui-badge")).toHaveText(status);
    else await expect(page.getByRole("combobox", { name: "Žák v evidenci" })).toBeVisible();
    for (const width of [1410, 320]) {
      await page.setViewportSize({ width, height: 780 });
      const main = page.locator("main.app-main");
      await expect
        .poll(() => main.evaluate((e) => e.scrollWidth - e.clientWidth))
        .toBeLessThanOrEqual(1);
      if (action) {
        await page.getByRole("button", { name: action, exact: true }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toBeVisible();
        await expect
          .poll(() => dialog.evaluate((e) => e.scrollWidth - e.clientWidth))
          .toBeLessThanOrEqual(1);
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
      }
    }
    if (section === "incidents") {
      await page.getByRole("radio", { name: "Zaměstnanci" }).check({ timeout: 5000 });
      await expect(page.getByText("Sborovna")).toBeVisible();
      await page.getByRole("button", { name: "Posoudit hlášení" }).click();
      const assessment = page.getByRole("dialog", { name: "Posoudit hlášení" });
      await expect(assessment.getByText("Sborovna")).toBeInViewport();
      await expect(assessment.getByRole("combobox", { name: "Potřeba hlášení" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(assessment).toHaveCount(0);
    }
  }
  await page.goto(
    "/app/school?schoolArea=administration&adminSection=history&registryStudent=student",
  );
  await expect(page.getByRole("heading", { name: "Zahájení studia Platný záznam" })).toBeVisible();
  await page.getByRole("button", { name: "Opravit záznam" }).click({ timeout: 5000 });
  const editor = page.getByRole("dialog");
  await expect(editor).toBeVisible();
  await expect(editor.locator('.ui-form-grid[data-layout="filters"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await page.getByText("Porovnat historii před přenosem").click({ timeout: 5000 });
  await page
    .locator('dialog input[type="file"]')
    .setInputFiles(
      { name: "history.json", mimeType: "application/json", buffer: Buffer.from("{}") },
      { timeout: 5000 },
    );
  await expect(
    page.getByText("Použijte šablonu verze 1 s 1 až 500 událostmi do 1 MB."),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  organizations.push({ id: "b", name: "Škola B" });
  await open("documents");
  await expect(page.getByText("Školní řád school-a")).toBeVisible();
  await page.getByRole("combobox", { name: "Organizace", exact: true }).click();
  await page.getByRole("option", { name: "Škola B" }).click();
  await expect(page.getByText("Školní řád school-b")).toBeVisible();
  for (const width of [1410, 320]) {
    await page.setViewportSize({ width, height: 720 });
    await page.getByRole("button", { name: "Zaznamenat schválení" }).click();
    await expect(editor.getByText("Školní řád school-b")).toBeVisible();
    await expect(editor.getByText("2026", { exact: true })).toBeVisible();
    await expect(editor.getByText("Spis 24/2026")).toBeVisible();
    const approve = editor.getByRole("button", { name: "Zaznamenat schválení" });
    await expect(approve).toBeDisabled();
    await expect(editor.getByRole("heading", { name: "Zaznamenat schválení" })).toBeFocused();
    await expect(editor.getByText("Školní řád school-b")).toBeInViewport();
    await expect
      .poll(() => editor.evaluate((e) => e.scrollWidth - e.clientWidth))
      .toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await page.getByRole("button", { name: "Přidat novou verzi" }).click();
    await expect(editor.getByText("Předchozí verze")).toBeVisible();
    await expect(editor.getByText("2026", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
  }
  await expect(page.getByText("Školní řád school-a")).toHaveCount(0);
  await page.getByRole("button", { name: "Zaznamenat schválení" }).click();
  await editor.getByRole("textbox").fill("  Zápis z rady školy  ");
  await editor.getByRole("button", { name: "Zaznamenat schválení" }).click();
  await expect(page.getByRole("dialog", { name: "Zaznamenat schválení" })).toHaveCount(0);
  expect(approval).toMatchObject({ expected_revision: 3, note: "Zápis z rady školy" });
  await expect(page.locator("main .ui-record-row h3 .ui-badge")).toHaveText(
    "Schválení zaznamenáno",
  );
});
