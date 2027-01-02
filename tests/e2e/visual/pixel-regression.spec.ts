import { expect, type Page, test } from "@playwright/test";

import { version } from "../../../apps/web/package.json";
import { applyPreferences } from "../support/audit/states-prefs";
import { openControls } from "../support/controls";
import { example } from "../support/visual-example";

const snapshotsEnabled = process.env.BOD_VISUAL_SNAPSHOTS === "1";

const viewports = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
] as const;

type MockedScreen = {
  id: string;
  path: string;
  heading: string;
  public?: boolean;
};

const coreScreens: MockedScreen[] = [
  { id: "login", path: "/login", heading: "Přihlášení", public: true },
  { id: "activate", path: "/activate", heading: "Aktivovat účet", public: true },
  { id: "reset", path: "/password-reset", heading: "Obnova hesla", public: true },
  { id: "profile-details", path: "/app/settings/profile", heading: "Osobní informace" },
  {
    id: "profile-preferences",
    path: "/app/settings/profile?section=preferences",
    heading: "Jazyk rozhraní",
  },
  { id: "appearance", path: "/app/settings/appearance", heading: "Vzhled a přístupnost" },
  { id: "security", path: "/app/settings/security?section=password", heading: "Změnit heslo" },
  {
    id: "system-configuration",
    path: "/app/settings/system?systemSection=configuration",
    heading: "Jazyk a čas školy",
  },
  {
    id: "system-policies",
    path: "/app/settings/system?systemSection=policies",
    heading: "Pravidla zpracování dat",
  },
  {
    id: "system-modules",
    path: "/app/settings/system?systemSection=modules",
    heading: "Agendy školy",
  },
  {
    id: "system-modules-community",
    path: "/app/settings/system?systemSection=modules&library=community",
    heading: "Komunitní moduly",
  },
  { id: "access-accounts", path: "/app/settings/access?section=accounts", heading: "Účty školy" },
  { id: "access-roles", path: "/app/settings/access?section=roles", heading: "Role a oprávnění" },
  { id: "notifications", path: "/app/notifications", heading: "Oznámení" },
];

const moduleFixtures = [
  { id: "fixture-workspace", source: "apps/web/tests/VisualWorkspace.tsx" },
  { id: "fixture-header-actions", source: "apps/web/tests/HeaderActionsExample.tsx" },
  { id: "fixture-timetable", source: "modules/timetable/web/tests/VisualExamples.tsx" },
  { id: "fixture-lesson-changes", source: "modules/timetable/web/tests/LessonChangesExample.tsx" },
  { id: "fixture-classbook", source: "modules/classbook/web/tests/JournalExample.tsx" },
  { id: "fixture-communication", source: "modules/communication/web/tests/SpacingExample.tsx" },
  { id: "fixture-school-group", source: "modules/school/web/tests/GroupExample.tsx" },
] as const;

async function mockDeterministicApi(page: Page, isPublic: boolean) {
  await page.route("**/api/v1/**", (route) => route.abort());
  await page.route("**/api/v1/system/configuration", (route) =>
    route.fulfill({ json: { locale: "cs", timezone: "Europe/Prague", revision: "example" } }),
  );
  if (isPublic) return;
  const admin = {
    id: "admin",
    username: "test.admin",
    first_name: "Správce",
    last_name: "Školy",
    display_name: "Správce školy",
    email: "spravce@skola.example",
    email_verified_at: "2026-09-01T08:00:00Z",
    active_role: "admin",
    roles: ["admin"],
    is_active: true,
    must_change_password: false,
    locale: "cs",
    permissions: [
      "school.manage",
      "users.manage",
      "roles.manage",
      "audit.read",
      "profile.self.read",
      "profile.self.update",
    ],
  };
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: admin }));
  await page.route("**/api/v1/auth/sessions", (route) =>
    route.fulfill({
      json: [
        {
          id: "sess-1",
          current: true,
          user_agent: "Mozilla/5.0",
          created_at: "2026-09-07T07:00:00Z",
          last_seen_at: "2026-09-07T08:25:00Z",
        },
      ],
    }),
  );
  await page.route("**/api/v1/auth/mfa/status", (route) =>
    route.fulfill({ json: { enabled: false, recovery_codes_remaining: 0 } }),
  );
  await page.route("**/api/v1/auth/login-methods", (route) =>
    route.fulfill({ json: { password: true, totp: false, passkey: false, email_code: false } }),
  );
  await page.route("**/api/v1/system/plugins", (route) =>
    route.fulfill({
      json: {
        core_version: version,
        modules: [
          {
            id: "school",
            title: "Škola",
            entry: "school.js",
            roles: {},
            role_contexts: {},
            version,
            requires: [],
          },
          {
            id: "timetable",
            title: "Rozvrh",
            entry: "timetable.js",
            roles: {},
            role_contexts: {},
            version,
            requires: ["school"],
          },
        ],
      },
    }),
  );
  await page.route("**/api/v1/system/policies", (route) =>
    route.fulfill({
      json: [
        {
          dataset: "core.audit",
          configured: true,
          retention_days: 365,
          legal_basis: "Zákonná povinnost",
          purpose: "Bezpečnostní audit",
          recipients: ["Správce školy"],
          revision: "rev-1",
        },
      ],
    }),
  );
  await page.route("**/api/v1/admin/role-catalog", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/admin/roles", (route) =>
    route.fulfill({
      json: [
        {
          code: "admin",
          name: "Administrátor",
          description: "Správa systému",
          permission_codes: ["users.manage", "roles.manage", "audit.read"],
          revision: "rev-admin",
        },
      ],
    }),
  );
  await page.route("**/api/v1/admin/permissions", (route) =>
    route.fulfill({
      json: [
        { code: "users.manage", description: "Spravovat účty" },
        { code: "roles.manage", description: "Spravovat role" },
        { code: "audit.read", description: "Číst audit" },
      ],
    }),
  );
  await page.route("**/api/v1/admin/user-directory**", (route) =>
    route.fulfill({ json: { items: [admin], total: 1 } }),
  );
  await page.route("**/api/v1/notifications**", (route) =>
    route.fulfill({ json: { items: [], unread_count: 0, next_cursor: null } }),
  );
}

test.describe("Pixelová regrese (Linux Docker / CI baselines)", () => {
  test.skip(
    !snapshotsEnabled,
    "Pixelová regrese se spouští přes pnpm test:visual:snapshots (pinovaný Linux Docker obraz).",
  );

  for (const screen of coreScreens) {
    test(`snapshot · ${screen.id}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-09-07T08:30:00Z"));
      await mockDeterministicApi(page, Boolean(screen.public));
      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(screen.path);
        await expect(
          page.getByRole("heading", { name: new RegExp(screen.heading, "i") }).first(),
        ).toBeVisible();
        for (const theme of ["light", "dark"] as const) {
          await applyPreferences(page, {
            theme,
            corners: "soft",
            density: "standard",
            reduceMotion: true,
          });
          await expect(page).toHaveScreenshot(`${screen.id}-${vp.name}-${theme}.png`, {
            animations: "disabled",
            caret: "hide",
            fullPage: true,
            maxDiffPixelRatio: 0.01,
          });
        }
      }
    });
  }

  test("snapshot · controls-gallery", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-09-07T08:30:00Z"));
    for (const sub of ["", "/records", "/navigation"]) {
      const slug = sub ? sub.slice(1) : "index";
      await page.setViewportSize({ width: 1280, height: 800 });
      await openControls(page, sub);
      await page.locator(".specimen-content").waitFor();
      for (const theme of ["light", "dark"] as const) {
        await applyPreferences(page, {
          theme,
          corners: "soft",
          density: "standard",
          reduceMotion: true,
        });
        await expect(page).toHaveScreenshot(`controls-${slug}-${theme}.png`, {
          animations: "disabled",
          caret: "hide",
          fullPage: true,
          maxDiffPixelRatio: 0.01,
        });
      }
    }
  });

  for (const fixture of moduleFixtures) {
    test(`snapshot · ${fixture.id}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-09-07T08:30:00Z"));
      await page.setViewportSize({ width: 1280, height: 800 });
      await example(page, fixture.source);
      await page
        .locator(
          "html[data-example-loaded] body :is(button,input,article,section,h1,h2,h3):visible",
        )
        .first()
        .waitFor();
      for (const theme of ["light", "dark"] as const) {
        await applyPreferences(page, {
          theme,
          corners: "soft",
          density: "standard",
          reduceMotion: true,
        });
        await expect(page).toHaveScreenshot(`${fixture.id}-${theme}.png`, {
          animations: "disabled",
          caret: "hide",
          fullPage: true,
          maxDiffPixelRatio: 0.01,
        });
      }
    });
  }
});
