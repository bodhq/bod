import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import { version } from "../../../apps/web/package.json";

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const snapshotsEnabled = process.env.BOD_VISUAL_SNAPSHOTS === "1";

type Screen = {
  id: string;
  path: string;
  heading: string;
  public?: boolean;
};

const screens: Screen[] = [
  { id: "login", path: "/login", heading: "Přihlášení", public: true },
  {
    id: "profile-details",
    path: "/app/settings/profile",
    heading: "Osobní informace",
  },
  {
    id: "profile-preferences",
    path: "/app/settings/profile?section=preferences",
    heading: "Jazyk rozhraní",
  },
  {
    id: "security",
    path: "/app/settings/security?section=password",
    heading: "Změnit heslo",
  },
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
  { id: "appearance", path: "/app/settings/appearance", heading: "Vzhled a přístupnost" },
  { id: "access-accounts", path: "/app/settings/access?section=accounts", heading: "Účty školy" },
  { id: "access-roles", path: "/app/settings/access?section=roles", heading: "Role a oprávnění" },
  { id: "notifications", path: "/app/notifications", heading: "Oznámení" },
];

const viewports = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 375, height: 812 },
] as const;

async function mockApi(page: Page, isPublic: boolean) {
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

async function assertGeneralInvariants(page: Page) {
  const report = await page.evaluate(() => {
    const root = document.documentElement;
    const overflow = root.scrollWidth - root.clientWidth;
    const emptyFeedbackHeights = [...document.querySelectorAll(".ui-form-feedback")]
      .filter((el) => !el.textContent?.trim())
      .map((el) => el.getBoundingClientRect().height)
      .filter((height) => height > 2);
    return { overflow, emptyFeedbackHeights };
  });
  expect(report.overflow, "Horizontal overflow detected").toBeLessThanOrEqual(1);
  expect(report.emptyFeedbackHeights, "Empty FormFeedback reserved visible height").toEqual([]);
}

for (const screen of screens) {
  for (const theme of ["light", "dark"] as const) {
    test(`screen · ${screen.id} · ${theme}`, async ({ page }) => {
      const pageErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
      await page.clock.setFixedTime(new Date("2026-09-07T08:30:00Z"));
      await mockApi(page, Boolean(screen.public));

      for (const viewport of viewports) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto(screen.path);
        await expect(page.getByRole("heading", { name: screen.heading }).first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);

        await assertGeneralInvariants(page);

        const a11y = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
        expect(a11y.violations, `${screen.id} ${theme} ${viewport.name} a11y`).toEqual([]);

        if (snapshotsEnabled) {
          await expect(page).toHaveScreenshot(`${screen.id}-${theme}-${viewport.name}.png`, {
            animations: "disabled",
            fullPage: true,
            maxDiffPixelRatio: 0.01,
          });
        }
      }
      expect(pageErrors, "Uncaught page errors").toEqual([]);
    });
  }
}
