// Disposable local school only. Saves and restores the teacher's attendance fixture.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, chromium, expect } from "@playwright/test";

import { attendanceRoster, openPage, signIn, wcagTags } from "./workflow-helpers";

async function main() {
  const [fixturePath, output] = process.argv.slice(2);
  if (!fixturePath || !output)
    throw new Error(
      "Usage: node tests/e2e/scenarios/mobile-workflows.ts access.json output-directory",
    );
  const fixture = JSON.parse(await fs.readFile(fixturePath, "utf8"));
  assert(
    fixture.project.startsWith("bod-preview-") && new URL(fixture.origin).hostname === "127.0.0.1",
    "Use the disposable local preview school.",
  );
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch();
  const errors: string[] = [],
    report: Record<string, unknown>[] = [];
  let teacherContext: BrowserContext | undefined;
  let baseline: unknown;
  let lessonId: string | undefined;
  const headers = { Origin: fixture.origin, "X-Requested-With": "bod" };
  try {
    for (const role of [
      "teacher",
      "parent",
      ...(fixture.student ? ["student"] : []),
      "manager",
      ...(fixture.admin ? ["admin"] : []),
    ]) {
      const context = await browser.newContext({
        baseURL: fixture.origin,
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      if (role === "teacher") teacherContext = context;
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(error.message));
      await signIn(page, fixture[role]);
      await expect(page.getByText("Pracovní prostor", { exact: true })).toHaveCount(0);
      for (const [width, height] of [
        [390, 844],
        [320, 568],
        [844, 390],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.getByRole("button", { name: "Otevřít navigaci" }).click();
        const menu = page.getByRole("dialog", { name: "Navigace", exact: true });
        await expect(menu).toBeVisible();
        await expect(
          menu.getByRole("button", { name: "Zavřít navigaci", exact: true }),
        ).toHaveCount(1);
        await expect(menu.getByRole("button", { name: "Zavřít", exact: true })).toHaveCount(0);
        const logoutButton = menu.getByRole("button", { name: "Odhlásit se" });
        await expect(logoutButton).toBeInViewport({ ratio: 1 });
        const logout = await logoutButton.boundingBox();
        assert(logout, `${role}: missing logout box`);
        assert(
          logout.y >= 0 && logout.y + logout.height <= height,
          `${role}: logout outside ${width}×${height}`,
        );
        report.push({ role, menu: { width, height, logoutBottom: logout.y + logout.height } });
        await page.screenshot({ path: path.join(output, `${role}-menu-${width}.png`) });
        await menu.getByRole("button", { name: "Zavřít navigaci" }).click();
        await expect(page.getByRole("button", { name: "Otevřít navigaci" })).toBeFocused();
      }
      await page.setViewportSize({ width: 390, height: 844 });
      const targets =
        role === "teacher"
          ? [`/app/classbook?den=${fixture.day}`, "/app/timetable"]
          : role === "admin"
            ? ["/app/settings/access"]
            : role === "parent" || role === "student"
              ? ["/app", "/app/classbook?view=attendance", "/app/classbook?view=excuses"]
              : ["/app", "/app/school", "/app/rooms", "/app/timetable?view=manage"];
      for (const target of targets) {
        await openPage(page, target);
        const axe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
        assert.deepEqual(
          axe.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
          [],
          `${role}: axe ${target}`,
        );
        for (const fontSize of ["100%", "200%"])
          for (const width of [390, 320]) {
            await page.setViewportSize({ width, height: 844 });
            await page
              .locator("html")
              .evaluate((el, value) => (el.style.fontSize = value), fontSize);
            const layout = await page.locator(".app-main").evaluate((el) => ({
              width: el.clientWidth,
              scrollWidth: el.scrollWidth,
              height: el.scrollHeight,
            }));
            assert(
              layout.scrollWidth <= layout.width + 1,
              `${role}: overflow ${target} ${width}/${fontSize}`,
            );
            report.push({ role, target, viewportWidth: width, fontSize, ...layout });
          }
        await page.locator("html").evaluate((el) => (el.style.fontSize = "100%"));
        await page.setViewportSize({ width: 390, height: 844 });
        await page.locator(".app-main").evaluate((el) => (el.scrollTop = 0));
        await page.screenshot({
          path: path.join(output, `${role}-${target.replaceAll(/[^a-z0-9]/gi, "-")}.png`),
        });
      }
      if (role === "teacher") {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.goto(`/app/classbook?den=${fixture.day}`);
        const { roster, checkbox } = await attendanceRoster(page, fixture);
        await roster.evaluate((element) => element.scrollIntoView({ block: "start" }));
        await expect(checkbox).toBeInViewport({ ratio: 1 });
        const first = await checkbox.boundingBox(),
          bar = await page.locator(".lesson-save-bar").boundingBox();
        const actions = page.locator(".lesson-save-bar .ui-button");
        await expect(actions).toHaveCount(2);
        const [saveBox, signBox] = await Promise.all([
          actions.first().boundingBox(),
          actions.last().boundingBox(),
        ]);
        assert(first && bar && saveBox && signBox, "Missing classbook control bounds.");
        assert(
          Math.abs(saveBox.y - signBox.y) < 1 && Math.abs(saveBox.width - signBox.width) < 1,
          "Save and sign must share a row at 320px.",
        );
        assert(
          first.y >= 0 && first.y + first.height <= bar.y,
          "First pupil's attendance is covered by save controls.",
        );
        const contentHeight = await page.locator(".app-main").evaluate((el) => el.scrollHeight);
        assert(contentHeight < 3000, "Mobile roster is too long for this class.");
        const details = await (
          await context.request.get(
            `/api/v1/classbook/my-lessons?date_from=${fixture.day}&date_to=${new Date(Date.parse(`${fixture.day}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)}`,
          )
        ).json();
        const lesson = details.find((entry: { status: string }) => entry.status === "draft");
        assert(lesson);
        lessonId = lesson.id;
        const read = await (
          await context.request.get(`/api/v1/classbook/lessons/${lessonId}`)
        ).json();
        baseline = read.participants.map(
          (person: {
            student_id: string;
            attendance?: {
              status?: string;
              late_minutes?: number | null;
              missed_minutes?: number | null;
              note?: string | null;
            };
          }) => ({
            student_id: person.student_id,
            status: person.attendance?.status ?? "present",
            late_minutes: person.attendance?.late_minutes ?? null,
            missed_minutes: person.attendance?.missed_minutes ?? null,
            note: person.attendance?.note ?? null,
          }),
        );
        const before = await checkbox.isChecked();
        await checkbox.setChecked(!before);
        await page.route("**/api/v1/classbook/lessons/*/attendance", (route) =>
          route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({
              error: { code: "DATABASE_UNAVAILABLE", message: "Kontrolovaná chyba spojení" },
            }),
          }),
        );
        await page.getByRole("button", { name: "Uložit zápis", exact: true }).click();
        await expect(page.getByText("Databáze je dočasně nedostupná.")).toBeVisible();
        await expect(checkbox).toBeChecked({ checked: !before });
        await page.unroute("**/api/v1/classbook/lessons/*/attendance");
        const saved = page.waitForResponse(
          (r) =>
            r.request().method() === "PUT" && r.url().includes(`/lessons/${lessonId}/attendance`),
        );
        await page.getByRole("button", { name: "Uložit zápis", exact: true }).click();
        assert.equal((await saved).status(), 200);
        await page.reload();
        await expect(checkbox).toBeChecked({ checked: !before });
        report.push({
          role,
          oneTapAttendance: true,
          failedSavePreserved: true,
          reloadVerified: true,
          contentHeight,
          firstControlBottom: first.y + first.height,
          saveBarTop: bar.y,
        });
      }
      if (role !== "teacher") await context.close();
    }
    assert.deepEqual(errors, []);
    await fs.writeFile(path.join(output, "report.json"), JSON.stringify(report, null, 2));
    console.log(
      "PASS: responsive menus, portrait and landscape, role overviews, 200% text, axe, compact class roster, actual save/reload and failure recovery.",
    );
  } finally {
    if (baseline && teacherContext) {
      const restored = await teacherContext.request.put(
        `/api/v1/classbook/lessons/${lessonId}/attendance`,
        { headers, data: { records: baseline } },
      );
      assert.equal(restored.status(), 200, "Attendance fixture restoration failed");
    }
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
