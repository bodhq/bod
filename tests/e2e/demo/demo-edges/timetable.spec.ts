import { expect, test } from "@playwright/test";

import { useDemoSchool } from "../school";

useDemoSchool();

for (const failed of ["timetable", "rooms", "forms"]) {
  test(`an unavailable ${failed} module is isolated or recoverable from the timetable`, async ({
    page,
  }) => {
    let blocked = 0;
    const entry = (url: URL) =>
      url.pathname.endsWith(`/modules/${failed}/web/src/entry.tsx`) ||
      new RegExp(`^/modules/${failed}/[^/]+/mf-manifest[.]json$`).test(url.pathname);
    await page.route(entry, (route) => {
      blocked++;
      return failed === "timetable"
        ? route.abort("failed")
        : route.fulfill({ status: 503, body: "" });
    });
    let schedules = 0;
    const statuses: number[] = [];
    page.on("response", (response) => {
      if (new URL(response.url()).pathname === "/api/v1/timetable/schedule")
        statuses.push(response.status());
    });
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/v1/timetable/schedule") schedules++;
    });
    await page.goto("/app/timetable");
    const recovery = page.locator("main .ui-recovery-page");
    const loaded = async () => {
      await expect(page.locator(".schedule-controls")).toBeVisible({ timeout: 15000 });
      await expect.poll(() => statuses).toContain(200);
      await expect(recovery).toHaveCount(0);
      await expect(page).toHaveURL(/\/app\/timetable(?:\?|$)/);
    };
    if (failed === "forms") {
      await loaded();
      expect(blocked).toBeGreaterThan(0);
      return;
    }
    await expect(recovery.getByRole("alert")).toContainText(
      failed === "rooms" ? "K otevření je potřeba agenda Učebny" : "Načtení se nezdařilo",
      {
        timeout: 15000,
      },
    );
    expect(blocked).toBeGreaterThan(0);
    await expect(page.locator(".schedule-controls")).toHaveCount(0);
    await expect(recovery.getByRole("link")).toHaveAttribute("href", "/app");
    expect(schedules).toBe(0);
    await page.unroute(entry);
    await recovery.getByRole("button", { name: "Zkusit znovu" }).click();
    await loaded();
  });
}

test("substitution filters share the desktop axis and fit small screens", async ({ page }) => {
  await page.setViewportSize({ width: 1410, height: 820 });
  const now = new Date();
  const day = (now.getDay() + 6) % 7;
  const monday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() - day));
  const friday = new Date(monday.getTime() + 4 * 86400000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  await page.goto(
    `/app/timetable?view=changes&changesTab=lessons&changesFrom=${iso(monday)}&changesTo=${iso(friday)}`,
  );
  await expect(
    page.locator("main").getByText("Rozvrh", { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  const bar = page
    .locator(".substitution-workspace .ui-panel-toolbar")
    .filter({ hasText: "Vybrané" })
    .first();
  const choices = bar.locator(".ui-choice");
  await expect(choices).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1410, 1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    const rows = await choices.evaluateAll((nodes) =>
      nodes.map((node) => {
        const r = node.getBoundingClientRect();
        return Math.round(r.top + r.height / 2);
      }),
    );
    expect(new Set(rows).size).toBe(width < 400 ? 2 : 1);
    expect(await bar.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
      1,
    );
    if (width >= 1280) {
      const input = await bar.locator("input[type=search]").boundingBox();
      if (!input) throw new Error("Hledání hodiny");
      expect(Math.round(input.y + input.height / 2)).toBe(rows[0]);
    }
  }
});

test.describe("teacher workspace", () => {
  const teacher = process.env.BOD_TEACHER_STORAGE_STATE;
  if (teacher) test.use({ storageState: teacher });

  test("teacher request search can be cleared on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 1410, height: 820 });
    const now = new Date();
    const day = (now.getDay() + 6) % 7;
    const monday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() - day));
    const friday = new Date(monday.getTime() + 4 * 86400000);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    await page.goto(
      `/app/timetable?view=changes&changesTab=requests&changesFrom=${iso(monday)}&changesTo=${iso(friday)}`,
    );
    await expect(
      page.locator("main").getByText("Rozvrh", { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();
    await page.getByText("Návrhy změn", { exact: true }).filter({ visible: true }).first().click();
    await page.setViewportSize({ width: 320, height: 680 });
    const search = page.locator(".ui-pane-filters input[type=search]");
    await expect(
      page.getByText("Navrhnout změnu", { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(page.locator("main .ui-skeleton:visible")).toHaveCount(0);
    if (!teacher) test.skip(!(await search.isVisible()), "Vyžaduje hodiny ve zvoleném období");
    await search.fill("xyz-neexistuje");
    await page
      .getByRole("button", { name: "Vymazat hledání", exact: true })
      .last()
      .click({ timeout: 4000 });
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
  });
});

test("automatic timetable keeps period counts readable when narrowing the scope", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/timetable");
  const visible = (text: string) =>
    page.getByText(text, { exact: true }).filter({ visible: true }).first();
  await expect(visible("Rozvrh")).toBeVisible();
  const planning = visible("Tvorba rozvrhu");
  test.skip(!(await planning.isVisible()), "Vyžaduje správu rozvrhu");
  await planning.click();
  await visible("Sestavení").click();
  await visible("Sestavit automaticky").click();
  const remaining = visible("Zbývá umístit").locator("..");
  await expect(remaining).toContainText(/\d+/);
  const total = Number((await remaining.innerText()).match(/\d+/)?.[0]);
  await page.setViewportSize({ width: 320, height: 680 });
  const group = page.getByRole("radio", { name: /Podle skupiny/ });
  await group.click();
  await expect(group).toBeChecked();
  await expect(remaining).toBeInViewport();
  expect(Number((await remaining.innerText()).match(/\d+/)?.[0])).toBeLessThanOrEqual(total);
  expect(await remaining.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.getByRole("radio", { name: "Celá varianta" }).click();
  await expect(remaining).toContainText(String(total));
});

test("manual timetable keeps scope and first slot reachable on phones", async ({ page }) => {
  const versions = await page.request.get("/api/v1/timetable/timetable-versions");
  const draft = versions.ok()
    ? (
        (await versions.json()) as {
          id: string;
          name: string;
          status: string;
          teaching_plan_id: string;
        }[]
      ).find((row) => row.status === "draft" && row.name === "Pracovní varianta rozvrhu")
    : undefined;
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/timetable");
  const visible = (text: string) =>
    page.getByText(text, { exact: true }).filter({ visible: true }).first();
  await expect(visible("Rozvrh")).toBeVisible();
  const planning = visible("Tvorba rozvrhu");
  test.skip(!(await planning.isVisible()), "Vyžaduje správu rozvrhu");
  await planning.click();
  await visible("Sestavení").click();
  await expect(page).toHaveURL(/view=manage/);
  if (draft) {
    const url = new URL(page.url());
    url.searchParams.set("plan", draft.teaching_plan_id);
    url.searchParams.set("version", draft.id);
    await page.goto(url.toString());
  }
  const scope = page.locator("fieldset.planner-scope");
  const weekend = scope.getByRole("button", { name: "Zobrazit víkend" });
  const filters = scope.getByRole("button", { name: "Vyučující a víkend" });
  const switcher = page.locator(".planner-pane-switch");
  const canvas = page.locator(".planner-canvas-pane");
  await expect(weekend).toBeVisible();
  await expect(switcher).toBeHidden();
  await page.setViewportSize({ width: 320, height: 680 });
  await expect(filters).toBeVisible();
  await expect(weekend).toBeHidden();
  await expect(switcher).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(canvas.locator(".planner-place").first()).toBeInViewport({ ratio: 0.5 });
  const context = page.locator(".planner-context-switch:visible");
  await context.click();
  await expect(page.locator("#planner-context-selectors")).toBeVisible();
  await context.click();
  await filters.click();
  await weekend.click();
  await filters.click();
  await expect(scope).toContainText("Včetně víkendu");
  await switcher.getByRole("radio", { name: /Umístit/ }).click();
  await expect(canvas).toBeHidden();
  await expect(page.locator(".planner-side-content")).toBeVisible();
  await switcher.getByRole("radio", { name: "Rozvrh" }).click();
  await expect(canvas).toBeVisible();
  await page.setViewportSize({ width: 1410, height: 820 });
  await expect(filters).toBeHidden();
  await expect(weekend).toHaveAttribute("aria-pressed", "true");
  await weekend.click();
  await expect(weekend).toHaveAttribute("aria-pressed", "false");
  await page.setViewportSize({ width: 390, height: 720 });
  await visible("2. Sestavení").click({ timeout: 10000 });
  await visible("3. Kontrola a vydání").click({ timeout: 10000 });
  await expect(page).toHaveURL(/step=review/);
  await visible("3. Kontrola a vydání").click({ timeout: 10000 });
  await visible("2. Sestavení").click({ timeout: 10000 });
  await expect(canvas).toBeVisible();
});

test("visible timetable closes substitution tools when access becomes read-only", async ({
  page,
}) => {
  await page.clock.install();
  await page.setViewportSize({ width: 1410, height: 820 });
  const response = await page.request.get("/api/v1/auth/me");
  expect(response.ok()).toBe(true);
  const { permissions } = await response.json();
  test.skip(
    !permissions.includes("timetable.edit") || !permissions.includes("timetable.substitute"),
    "Vyžaduje správu rozvrhu a suplování",
  );
  let readOnly = false;
  await page.route("**/api/v1/auth/me", async (route) => {
    const response = await route.fetch();
    const account = await response.json();
    if (route.request().headers()["x-session-refresh"] === "skip") readOnly = true;
    await route.fulfill({
      response,
      json: readOnly ? { ...account, permissions: ["timetable.read"] } : account,
    });
  });
  await page.goto("/app/timetable?view=changes");
  const workspace = page.locator(".substitution-workspace");
  await expect(workspace).toBeVisible({ timeout: 15000 });
  const tools = page.getByText("Tvorba rozvrhu", { exact: true }).filter({ visible: true });
  await expect(tools.first()).toBeVisible();
  await page.clock.fastForward(61000);
  await expect.poll(() => readOnly).toBe(true);
  await expect(workspace).toHaveCount(0);
  await expect(tools).toHaveCount(0);
  await expect(page.locator("main").getByText("Rozvrh", { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.locator("main").getByText("Rozvrh", { exact: true }).first()).toBeVisible();
  await expect(page.locator(".schedule-controls")).toBeVisible();
  await expect(tools).toHaveCount(0);
  await expect(workspace).toHaveCount(0);
});
