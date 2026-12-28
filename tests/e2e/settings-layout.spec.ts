import { expect, test } from "@playwright/test";

import { version } from "../../apps/web/package.json";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.abort());
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      json: {
        id: "teacher",
        username: "test.teacher",
        display_name: "Test Teacher",
        active_role: "teacher",
        roles: ["teacher"],
        permissions: ["profile.self.read", "profile.self.update"],
        must_change_password: false,
      },
    }),
  );
  await page.route("**/api/v1/system/configuration", (route) =>
    route.fulfill({ json: { locale: "cs", timezone: "Europe/Prague", revision: "example" } }),
  );
  await page.route("**/api/v1/system/plugins", (route) =>
    route.fulfill({ json: { core_version: version, modules: [] } }),
  );
});

test("profile links collapse to a single menu and retain the current section", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/app/settings/profile");
  const rail = page.locator(".ui-settings-navigation");
  const current = rail.locator('a[aria-current="page"]');
  await expect(current).toHaveText("Osobní informace");
  const menu = rail.getByRole("button");
  await expect(menu).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(current).toBeHidden();
  await menu.press("Enter");
  await page.getByRole("link", { name: "Jazyk rozhraní" }).press("Enter");
  await expect(page).toHaveURL(/section=preferences/);
  await expect(menu).toContainText("Jazyk rozhraní");
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(current).toHaveText("Jazyk rozhraní");
  await page.goBack();
  await expect(current).toHaveText("Osobní informace");
});

test("appearance search returns to the selected group without exposing reset in results", async ({
  page,
}) => {
  await page.goto("/app/settings/appearance?appearance=layout");
  const rail = page.locator(".ui-settings-navigation");
  const search = rail.getByRole("searchbox");
  const reset = page.locator(".ui-settings-footer");
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByText("Hustota rozhraní", { exact: true })).toBeVisible();
    await search.fill("barevny motiv");
    await expect(page.getByText("Barevný motiv", { exact: true })).toBeVisible();
    await expect(reset).toBeHidden();
    await search.clear();
    await expect(reset).toBeVisible();
    await expect(page.getByText("Hustota rozhraní", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/appearance=layout/);
  }
});

test("search, categories and standalone actions keep one outer height", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/settings/appearance");
  await page.locator(".ui-settings-footer").waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const [density, expected] of [
    ["compact", 44],
    ["standard", 44],
    ["relaxed", 48],
  ] as const) {
    for (const corners of ["subtle", "soft", "round"]) {
      const geometry = await page.evaluate(
        ({ density, corners }) => {
          Object.assign(document.documentElement.dataset, { density, corners });
          const shape = (selector: string) => {
            const item = document.querySelector(selector);
            if (!item) throw new Error(selector);
            const css = getComputedStyle(item);
            return {
              height: item.getBoundingClientRect().height,
              radius: parseFloat(css.borderTopLeftRadius),
              inset: parseFloat(css.paddingLeft),
              gap: parseFloat(css.columnGap),
            };
          };
          return {
            controls: [
              ".app-sidebar .ui-search-trigger",
              ".app-sidebar .nav-list a.nav-link",
              ".module-topbar .responsive-navigation-links .nav-link",
              ".ui-settings-navigation input.ui-control",
              ".ui-settings-navigation .ui-choice > span",
              ".ui-settings-content .ui-choice-group[data-segmented] input:checked + span",
              ".ui-settings-footer .ui-button",
            ].map(shape),
            containers: [
              ".module-topbar .responsive-navigation-links",
              ".ui-settings-navigation",
              ".ui-settings-content .ui-choice-group[data-segmented]",
            ].map(shape),
          };
        },
        { density, corners },
      );
      const radius = corners === "round" ? expected / 2 : corners === "soft" ? 12 : 4;
      for (const control of geometry.controls)
        expect(control).toMatchObject({ height: expected, radius });
      for (const container of geometry.containers)
        expect(container).toMatchObject({ radius: radius + 6, inset: 6, gap: 6 });
    }
  }
});

test("category navigation and module content keep one axis across workspace widths", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/settings/appearance");
  await page.locator(".ui-settings-navigation").waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const mode of ["focused", "wide"]) {
      const samples = await page.locator(".module-layout").evaluate((root, mode) => {
        document.documentElement.dataset.contentWidth = mode;
        const content = root.querySelector(".module-layout-content");
        const bar = root.querySelector(".module-topbar > .responsive-navigation");
        if (!content || !bar) throw new Error("Missing module content or navigation");
        const previous = root.getAttribute("data-layout");
        const results = ["page", "wide", "workspace"].map((layout) => {
          root.setAttribute("data-layout", layout);
          const pageBox = content.getBoundingClientRect();
          const navBox = bar.getBoundingClientRect();
          const padding = parseFloat(getComputedStyle(root).getPropertyValue("--page-padding"));
          return [pageBox.left, pageBox.right, navBox.left, navBox.right, padding] as const;
        });
        if (previous === null) root.removeAttribute("data-layout");
        else root.setAttribute("data-layout", previous);
        return results;
      }, mode);
      for (const row of samples) {
        expect(row).toEqual(samples[0]);
        const [left, right, start, end, padding] = row;
        expect(start - left).toBeCloseTo(padding);
        expect(right - end).toBeCloseTo(padding);
      }
    }
  }
});

test("settings and inbox tabs share one page heading at each width", async ({ page }) => {
  test.setTimeout(90000);
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      json: {
        id: "test-admin",
        username: "test.admin",
        active_role: "admin",
        roles: ["admin"],
        permissions: [
          "profile.self.read",
          "profile.self.update",
          "school.manage",
          "roles.manage",
          "users.manage",
          "audit.read",
        ],
        must_change_password: false,
      },
    }),
  );
  await page.route("**/api/v1/notifications?*", (route) =>
    route.fulfill({ json: { items: [], unread_count: 0 } }),
  );
  await page.route("**/api/v1/notifications/work", (route) =>
    route.fulfill({ json: { providers: [] } }),
  );
  await page.route("**/api/v1/notifications/preferences", (route) =>
    route.fulfill({ json: [{ event_type: "identity.new_browser", enabled: true }] }),
  );
  for (const path of [
    "settings/profile",
    "settings/appearance",
    "settings/security",
    "settings/security/mfa",
    "settings/system",
    "settings/access",
    "notifications",
    "notifications?tab=work",
    "notifications?tab=preferences",
  ]) {
    await page.goto(`/app/${path}`);
    const title = page.locator('main .panel-header[data-variant="page"] h1');
    await expect(title).toBeVisible();
    await expect(page.locator("main h1")).toHaveCount(1);
    expect(new URL(page.url()).pathname).toBe(`/app/${path.split("?")[0]}`);
    if (path.endsWith("tab=preferences")) await expect(title).toHaveText("Nastavení oznámení");
    for (const width of [320, 400, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(title).toHaveCSS("font-size", width === 1280 ? "32px" : "26px");
      await expect(title).toHaveCSS("font-weight", "720");
      expect(await title.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    }
  }
});
