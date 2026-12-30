import { expect, test } from "@playwright/test";

import { version } from "../../../apps/web/package.json";

const security = "/app/settings/security";
const methods = "/api/v1/auth/methods";
const anonymous = { status: 401, json: { error: { code: "AUTH_UNAUTHENTICATED" } } };
const user = {
  id: "teacher",
  username: "test.teacher",
  display_name: "Test Teacher",
  active_role: "teacher",
  permissions: ["profile.self.read", "profile.self.update"],
  must_change_password: false,
};

test.beforeEach(async ({ page, baseURL }) => {
  await page.route("**/api/v1/**", (route) => route.abort());
  await page.route("**/api/v1/system/configuration", (route) =>
    route.fulfill({ json: { locale: "cs", timezone: "Europe/Prague", revision: "example" } }),
  );
  await page.route("**/api/v1/system/plugins", (route) =>
    route.fulfill({ json: { core_version: version, modules: [] } }),
  );
  await page.route(`**${methods}`, (route) =>
    route.fulfill({
      json: { origin: new URL(baseURL ?? page.url()).origin, school: false, email: false },
    }),
  );
});

for (const mfa of [true, false]) {
  test(`passkey registration requires existing factors only (MFA ${mfa})`, async ({ page }) => {
    await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: user }));
    await page.route("**/api/v1/auth/sessions", (route) => route.fulfill({ json: [] }));
    await page.route("**/api/v1/auth/mfa", (route) =>
      route.fulfill({ json: { enabled: mfa, remaining_recovery_codes: 0 } }),
    );
    await page.route(`**${methods}/linked`, (route) =>
      route.fulfill({
        json: {
          passkeys: [],
          school: false,
          policy: { passkey: true, passkey_alone: true, device: true, email: true, school: true },
        },
      }),
    );
    await page.route(`**${methods}/history`, (route) =>
      route.fulfill({
        json: [
          {
            id: "sign-in",
            created_at: "2026-01-02T03:04:05Z",
            user_agent: "Firefox/120.0",
            method: "passkey",
            new_device: true,
          },
        ],
      }),
    );
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(security);
    await page.getByRole("button", { name: /Zabezpečení a relace Přihlašování/ }).click();
    await page.getByRole("link", { name: "Historie přihlášení", exact: true }).click();
    await expect(page.getByText("Nový prohlížeč")).toBeVisible();
    await page.getByRole("button", { name: /Zabezpečení a relace Historie přihlášení/ }).click();
    await page.getByRole("link", { name: "Přihlašování", exact: true }).click();
    await page.getByRole("button", { name: "Přidat přístupový klíč" }).click();
    const dialog = page.getByRole("dialog");
    const factor = dialog.getByLabel("Ověřovací nebo záložní kód");
    const next = dialog.getByRole("button", { name: "Ověřit a pokračovat" });
    await expect(next).toBeDisabled();
    await dialog.locator("input[type=password]").fill("ExamplePassword");
    if (mfa) {
      await expect(next).toBeDisabled();
      await expect(dialog.getByText(/šestimístný kód/)).toBeVisible();
      await factor.fill("123456");
    } else {
      await expect(factor).toHaveCount(0);
    }
    await expect(next).toBeEnabled();
  });
}

test("login offers only configured alternatives and allows returning to password", async ({
  page,
}) => {
  await page.route("**/api/v1/auth/me", (route) => route.fulfill(anonymous));
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Použít přístupový klíč" })).toBeVisible();
  await expect(page.locator("input[name=username]")).toHaveAttribute(
    "autocomplete",
    "username webauthn",
  );
  await expect(page.getByText("Odkaz e-mailem")).toHaveCount(0);
  await page.getByText("Jiné přihlášené zařízení").click();
  const panel = page.locator(".login-panel");
  await page.evaluate(() => document.fonts.ready);
  await page.getByText("Zobrazit kód").waitFor();
  // Měříme stabilitu při validaci až po přechodu z hesla na přihlášení kódem.
  await panel.evaluate(async (el) => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    await Promise.all(el.getAnimations().map((animation) => animation.finished));
  });
  const initial = await panel.boundingBox();
  await page.getByText("Zobrazit kód").click();
  await expect(page.getByLabel("Uživatelské jméno")).toHaveAccessibleDescription(
    "Zadejte uživatelské jméno.",
  );
  expect(await panel.boundingBox()).toEqual(initial);
  await page.getByLabel("Uživatelské jméno").fill("teacher");
  await expect(panel.getByRole("alert")).toHaveCount(0);
  expect(await panel.boundingBox()).toEqual(initial);
  await expect(page.getByText("Zobrazit kód")).toBeEnabled();
  await page.getByText("Zpět k přihlašovacím údajům").click();
  await expect(page.locator("input[name=password]")).toBeVisible();
});

for (const section of ["roles", "accounts"]) {
  test(`administrators confirm ${section} security changes`, async ({ page }) => {
    const admin = {
      ...user,
      id: "admin",
      username: "test.admin",
      active_role: "admin",
      permissions: [...user.permissions, "roles.manage", "users.manage"],
    };
    const roles = [{ code: "teacher", name: "Test Teacher", permission_codes: [] }];
    const policy = {
      passkey: true,
      passkey_alone: true,
      device: true,
      email: true,
      school: true,
      revision: null,
    };
    await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: admin }));
    await page.route("**/api/v1/auth/mfa", (route) =>
      route.fulfill({ json: { enabled: true, remaining_recovery_codes: 2 } }),
    );
    await page.route("**/api/v1/admin/roles", (route) => route.fulfill({ json: roles }));
    await page.route("**/api/v1/admin/permissions", (route) => route.fulfill({ json: [] }));
    await page.route("**/api/v1/admin/role-catalog", (route) => route.fulfill({ json: roles }));
    await page.route("**/api/v1/admin/user-directory**", (route) =>
      route.fulfill({
        json: { items: [{ ...user, is_active: true, roles: ["teacher"] }], total: 1 },
      }),
    );
    await page.route(`**${methods}/policy/teacher`, (route) => route.fulfill({ json: policy }));
    await page.route(`**${methods}/recovery/teacher`, (route) =>
      route.fulfill({ json: { user, temporary_password: "example-only" } }),
    );
    await page.goto(`/app/settings/access?section=${section}`);
    await page.getByRole("button", { name: /Akce.*Test Teacher/ }).click({ timeout: 8000 });
    const role = section === "roles";
    await page.getByText(role ? "Pravidla přihlášení" : "Obnovit přístup", { exact: true }).click();
    const dialog = page.getByRole("dialog");
    const save = dialog.getByRole("button", { name: role ? "Uložit pravidla" : "Obnovit přístup" });
    await expect(save).toBeDisabled();
    if (role) {
      await dialog.getByRole("switch", { name: "Přístupové klíče" }).click();
      await expect(dialog.getByRole("switch", { name: /bez dalšího kódu/ })).toBeDisabled();
    } else await dialog.getByLabel(/opište/).fill(user.username);
    await dialog.locator("input[type=password]").fill("ExamplePassword");
    await expect(save).toBeDisabled();
    await dialog.getByLabel("Ověřovací nebo záložní kód").fill("123456");
    const request = page.waitForRequest(
      (req) =>
        req.url().includes(methods + (role ? "/policy/" : "/recovery/")) &&
        req.method() === (role ? "PUT" : "POST"),
    );
    await save.click();
    const body = (await request).postDataJSON();
    expect(body.otp).toBe("123456");
    if (role) expect(body.policy).toEqual({ ...policy, passkey: false, passkey_alone: false });
    else {
      expect(body.confirmed_username).toBe(user.username);
      await expect(dialog.getByText("example-only", { exact: false })).toBeVisible();
    }
  });
}

test("returning to a protected tab detects a session closed in another tab", async ({
  page,
  context,
}) => {
  let signedIn = true;
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill(signedIn ? { json: user } : anonymous),
  );
  await page.goto("/app/settings/appearance");
  await expect(page.getByText("Barevný motiv", { exact: true })).toBeVisible();
  const other = await context.newPage();
  await other.bringToFront();
  const expired = page.waitForResponse(
    (response) => response.url().endsWith("/api/v1/auth/me") && response.status() === 401,
  );
  signedIn = false;
  await other.close();
  await page.bringToFront();
  // bezhlavy prohlizec muze ponechat obe stranky viditelne
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expired;
  await expect(page).toHaveURL(/\/login\?error=unauthorized$/);
  await expect(page.locator('input[name="username"]')).toBeVisible();
});
