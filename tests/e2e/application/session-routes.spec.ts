import { expect, test } from "@playwright/test";

const user = {
  id: "teacher",
  username: "test.teacher",
  display_name: "Test Teacher",
  active_role: "teacher",
  permissions: [],
  must_change_password: false,
};
const anonymous = { status: 401, json: { error: { code: "AUTH_UNAUTHENTICATED" } } };

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.abort());
});

test("a signed-in visitor can leave a public 404 and bypass login", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: user }));
  await page.goto("/404");
  await expect(page.getByRole("heading", { name: /404/ })).toBeVisible();
  await page.getByRole("link", { name: "Na přehled" }).click();
  await expect(page).toHaveURL(/\/app$/);
  for (const path of ["/activate", "/password-reset"]) {
    await page.goto(path);
    await expect(page.locator(".login-form")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(path);
  }
  await page.goto("/login");
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.locator('input[name="username"]')).toHaveCount(0);
});

test("login restores a protected link including its query and fragment", async ({ page }) => {
  let signedIn = false;
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill(signedIn ? { json: user } : anonymous),
  );
  await page.route("**/api/v1/auth/login", (route) => {
    signedIn = true;
    return route.fulfill({ json: user });
  });
  const path = "/app/settings/appearance?view=theme#color";
  await page.goto(path);
  await expect(page).toHaveURL(/\/login$/);
  await page.locator('input[name="username"]').fill(user.username);
  await page.locator('input[name="password"]').fill("test-password");
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(path);
});

test("a failed check can be retried before showing the login form", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill(++attempts === 1 ? { status: 503, json: {} } : anonymous),
  );
  await page.goto("/app");
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "Zkusit znovu" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('input[name="username"]')).toBeVisible();
  expect(attempts).toBe(2);
});

test("a visible protected tab checks access without extending an expired session", async ({
  page,
}) => {
  await page.clock.install();
  const checks: string[] = [];
  await page.route("**/api/v1/auth/me", async (route) => {
    const mode = route.request().headers()["x-session-refresh"] ?? "allow";
    checks.push(mode);
    await route.fulfill(mode === "skip" ? anonymous : { json: user });
  });
  await page.goto("/app");
  await expect.poll(() => checks.length).toBeGreaterThan(0);
  await expect(page.locator("main").first()).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(page).toHaveURL(/\/login\?error=unauthorized/);
  expect(checks.filter((value) => value === "skip")).toHaveLength(1);
  await expect(page.locator('input[name="username"]')).toBeVisible();
});

test("a mandatory password change interrupts an open workspace", async ({ page }) => {
  await page.clock.install();
  let required = false;
  await page.route("**/api/v1/auth/me", async (route) => {
    if (route.request().headers()["x-session-refresh"] === "skip") required = true;
    await route.fulfill({ json: { ...user, must_change_password: required } });
  });
  await page.goto("/app/settings/appearance");
  await expect(page.locator("main").first()).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(page).toHaveURL(/\/app\/settings\/security$/);
  await expect(page.locator("input[type=password]").first()).toBeVisible();
  await page.goto("/app/settings/appearance");
  await expect(page).toHaveURL(/\/app\/settings\/security$/);
});
