import { expect, test } from "@playwright/test";

import { version } from "../../../apps/web/package.json";
import { inspectSpacing } from "../support/visual-scan";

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
          const find = (selector: string) => {
            const item = document.querySelector(selector);
            if (!item) throw new Error(selector);
            return item;
          };
          const shape = (selector: string) => {
            const item = find(selector);
            const css = getComputedStyle(item);
            return {
              height: item.getBoundingClientRect().height,
              radius: parseFloat(css.borderTopLeftRadius),
              inset: parseFloat(css.paddingLeft),
              gap: parseFloat(css.columnGap),
            };
          };
          const rail = (panel: string, search: string, row: string, list: string) => {
            const rect = (selector: string) => find(panel + selector).getBoundingClientRect();
            const frame = rect("");
            const field = rect(search);
            const first = rect(row);
            const style = getComputedStyle(find(panel + row));
            return {
              width: frame.width,
              fieldWidth: field.width,
              inset: first.left - frame.left,
              rowWidth: first.width,
              icon: rect(`${row} > svg`).left - frame.left,
              gap: first.top - field.bottom,
              rowGap: shape(panel + list).gap,
              font: style.fontSize,
              weight: style.fontWeight,
            };
          };
          return {
            shell: rail(".app-sidebar", " .sidebar-search", " .nav-list a.nav-link", " .nav-list"),
            settings: rail(
              ".ui-settings-navigation",
              " input.ui-control",
              " .ui-choice > span",
              " .ui-choice-group",
            ),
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
              ".ui-settings-content .ui-choice-group[data-segmented]",
            ].map(shape),
          };
        },
        { density, corners },
      );
      const radius = corners === "round" ? expected / 2 : corners === "soft" ? 12 : 4;
      for (const control of geometry.controls)
        expect(control).toMatchObject({ height: expected, radius });
      expect(geometry.settings).toEqual(geometry.shell);
      expect(geometry.containers).toMatchObject([
        { radius: radius + 6, inset: 6, gap: 6 },
        { radius: radius + 6, inset: 6, gap: 6 },
      ]);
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

test("sidebar and module tabs keep concentric corners and a common axis", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/settings/appearance");
  const rail = page.locator(".app-shell > .app-sidebar");
  const toggle = rail.locator(".sidebar-toggle");
  await expect(page.locator(".ui-settings-footer")).toBeVisible();
  for (const collapsed of [false, true]) {
    if (collapsed) await toggle.click();
    await expect(rail).toHaveAttribute("data-collapsed", String(collapsed));
    for (const density of ["compact", "standard", "relaxed"]) {
      for (const corners of ["subtle", "soft", "round"]) {
        const offsets = await rail.evaluate(
          (sidebar, settings) => {
            Object.assign(document.documentElement.dataset, settings);
            const tabs = document.querySelector(".module-topbar .responsive-navigation-links");
            const button = sidebar.querySelector(".sidebar-toggle");
            const first = tabs?.querySelector(".nav-link");
            if (!tabs || !button || !first) throw new Error("Missing navigation controls");
            const panel = sidebar.getBoundingClientRect();
            const action = button.getBoundingClientRect();
            const bar = tabs.getBoundingClientRect();
            const tab = first.getBoundingClientRect();
            const radius = (node: Element) =>
              parseFloat(getComputedStyle(node).borderTopRightRadius);
            return [
              panel.right - action.right,
              action.top - panel.top,
              radius(sidebar) - radius(button),
              tab.left - bar.left,
              tab.top - bar.top,
              radius(tabs) - radius(first),
              action.top - bar.top,
              bar.bottom - action.bottom,
            ];
          },
          { density, corners },
        );
        expect(offsets, JSON.stringify({ collapsed, density, corners })).toEqual(Array(8).fill(6));
      }
    }
  }
});

test.describe("floating navigation", () => {
  test.use({ hasTouch: true });

  test("keeps its frame across tablet, phone and landscape", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 826, height: 832 });
    await page.goto("/app/settings/appearance");
    await expect(page.locator(".ui-settings-footer")).toBeVisible();
    await page.locator(".app-shell > .app-sidebar .sidebar-toggle").click();
    const drawer = page.locator(".mobile-navigation:modal");
    const content = page.locator(".app-shell-content");
    const shade = page.locator(".app-shell > .ui-drawer-shade");
    await expect(shade).toHaveCSS("mask-image", /linear-gradient\(to left/);
    await expect(content).toHaveCSS("opacity", "0.5");
    for (const [width, height] of [
      [826, 832],
      [390, 780],
      [320, 540],
      [740, 320],
      [768, 600],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(drawer).toBeVisible();
      const bounds = await drawer.evaluate((el) => {
        const panel = el.querySelector(".app-sidebar");
        const box = el.getBoundingClientRect();
        const close = el.querySelector(".sidebar-brand button")?.getBoundingClientRect();
        if (!panel || !close) throw new Error("Missing drawer controls");
        return [
          box.left,
          box.top,
          innerHeight - box.bottom,
          innerWidth - box.right >= 40,
          close.top - box.top,
          box.right - close.right,
          panel.scrollWidth - panel.clientWidth,
          getComputedStyle(el).borderTopLeftRadius !== "0px",
        ];
      });
      expect(bounds).toEqual([8, 8, 8, true, 8, 8, 0, true]);
    }
    // The fixture only has Home. Force overflow to scroll that link under the sticky header.
    await page.addStyleTag({
      content: ".mobile-navigation .sidebar-overview { min-height: 120vh }",
    });
    const panel = drawer.locator(".app-sidebar");
    await panel.evaluate((el) => {
      el.scrollTop = 42;
    });
    await expect
      .poll(() =>
        panel.evaluate((el) => {
          const link = el.querySelector(".sidebar-overview .nav-link")?.getBoundingClientRect();
          if (!link || el.scrollTop < 40) return false;
          return !!document
            .elementFromPoint(link.left + 20, link.top + 16)
            ?.closest(".sidebar-brand");
        }),
      )
      .toBe(true);
    await page.setViewportSize({ width: 1024, height: 740 });
    await expect(drawer).toHaveCount(0);
    await expect(shade).toBeHidden();
    await expect(content).toHaveCSS("opacity", "1");
    await page.setViewportSize({ width: 390, height: 700 });
    const trigger = page.locator(".mobile-shell-header > button").first();
    await trigger.click();
    await expect(drawer).toBeVisible();
    await page.mouse.click(380, 200);
    await expect(drawer).toHaveCount(0);
    await trigger.click();
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
  });
});

test("desktop sidebar and workspace share a moving edge in both directions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/settings/appearance");
  await expect(page.locator(".ui-settings-footer")).toBeVisible();
  const shell = page.locator(".app-shell");
  const frames = await shell.evaluate(async (root) => {
    const rail = root.querySelector(".app-sidebar");
    const content = root.querySelector(".app-shell-content");
    const toggle = rail?.querySelector<HTMLButtonElement>(".sidebar-toggle");
    const bell = rail?.querySelector(".inbox-bell");
    if (!rail || !content || !toggle || !bell) throw new Error("Missing desktop navigation");
    const read = () => {
      const { left, right } = content.getBoundingClientRect();
      const { x, y } = bell.getBoundingClientRect();
      return { left, right, x, y, gap: left - rail.getBoundingClientRect().right };
    };
    const result = [read()];
    for (let i = 0; i < 2; i++) {
      toggle.click();
      await Promise.resolve();
      await Promise.resolve();
      getComputedStyle(root).gridTemplateColumns;
      if (!root.getAnimations().length) await new Promise(requestAnimationFrame);
      const [track] = root.getAnimations();
      if (!track?.effect) throw new Error("Missing sidebar motion");
      track.pause();
      for (const fraction of [0.2, 0.6, 1]) {
        track.currentTime = Number(track.effect.getTiming().duration) * fraction;
        result.push(read());
      }
      track.finish();
    }
    return result;
  });
  const [start, closing, narrower, collapsed, opening, wider, end] = frames;
  if (!start || !closing || !narrower || !collapsed || !opening || !wider || !end)
    throw new Error("Missing sidebar frames");
  for (const frame of frames) {
    expect(frame.right).toBe(start.right);
    expect(frame.x).toBeCloseTo(start.x, 1);
    expect(frame.y).toBeCloseTo(start.y, 1);
    expect(frame.gap).toBeCloseTo(start.gap, 1);
  }
  expect(closing.left).toBeGreaterThan(narrower.left);
  expect(opening.left).toBeLessThan(wider.left);
  expect(collapsed.left - narrower.left).toBeGreaterThan(1);
  expect(collapsed.left - narrower.left).toBeLessThan(4);
  expect(wider.left - end.left).toBeGreaterThan(1);
  expect(wider.left - end.left).toBeLessThan(4);
  expect(end.left).toBe(start.left);
});

test("sidebar unread counts fit inside the panel at both widths", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 720 });
  let count = 1;
  await page.route("**/api/v1/notifications?*", (route) =>
    route.fulfill({ json: { items: [], unread_count: count } }),
  );
  for (count of [1, 10, 125]) {
    await page.goto("/app/settings/appearance");
    const rail = page.locator(".app-sidebar");
    const toggle = rail.locator(".sidebar-toggle");
    for (const target of [".sidebar-bell-label", ".inbox-bell"]) {
      const badge = rail.locator(`${target} > .ui-count-indicator`);
      await expect(badge).toHaveText(count > 99 ? "99+" : String(count));
      await expect(badge).toHaveCSS("opacity", "1");
      const bounds = await rail.boundingBox();
      const box = await badge.boundingBox();
      if (!bounds || !box) throw new Error("Missing unread count");
      expect(box.x).toBeGreaterThan(bounds.x);
      expect(box.x + box.width).toBeLessThan(bounds.x + bounds.width);
      await toggle.click();
    }
    await page.setViewportSize({ width: 320, height: 680 });
    const mobileCount = page.locator(".mobile-shell-header .inbox-bell > .ui-count-indicator");
    await expect(mobileCount).toHaveText(count > 99 ? "99+" : String(count));
    const mobileBox = await mobileCount.boundingBox();
    if (!mobileBox) throw new Error("Missing mobile count");
    expect(mobileBox.y).toBeGreaterThanOrEqual(4);
    await page.setViewportSize({ width: 1440, height: 720 });
  }
});

test("spacing of notification preview and inbox keeps read actions aligned", async ({ page }) => {
  const items = Array.from({ length: 6 }, (_, index) => ({
    id: String(index),
    sequence: 10 - index,
    event_type: "identity.new_browser",
    source_type: "account_security",
    created_at: "2026-09-10T09:00:00Z",
    read_at: index === 1 ? "2026-09-10T10:00:00Z" : null,
    parameters: {},
  }));
  await page.route("**/api/v1/notifications?*", (route) =>
    route.fulfill({ json: { items, unread_count: 5 } }),
  );
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await page.goto("/app/notifications");
    const inbox = page.locator("main .inbox-feed");
    await expect(inbox.locator(".inbox-entry")).toHaveCount(6);
    await page.locator(".sidebar-notifications:visible").first().click();
    const preview = page.locator(".ui-popover:visible .inbox-feed");
    await expect(preview.locator(".inbox-entry")).toHaveCount(5);
    await page.evaluate(() => document.fonts.ready);
    expect.soft((await inspectSpacing(page)).issues, `spacing @ ${width}`).toEqual([]);
    for (const feed of [preview, inbox]) {
      const icon = feed.locator(".inbox-icon").first();
      if (width === 1280) await expect(icon).toBeVisible();
      else await expect(icon).toBeHidden();
      const targets = feed.locator(".inbox-target");
      const [first, second] = await targets.evaluateAll((rows) =>
        rows.map((row) => row.getBoundingClientRect().right),
      );
      if (first === undefined || second === undefined) throw new Error("Missing inbox rows");
      expect(first).toBeCloseTo(second, 0);
      expect(
        await feed.evaluate((list) => list.scrollWidth - list.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
    await page.keyboard.press("Escape");
    await expect(preview).toBeHidden();
  }
});

test("failed inbox can recover to an empty state without losing its toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  let offline = true;
  await page.route("**/api/v1/notifications?*", (route) =>
    offline
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: { items: [], unread_count: 0 } }),
  );
  await page.goto("/app/notifications");
  const main = page.locator("main");
  const retry = main.getByRole("button", { name: "Zkusit znovu" });
  await expect(retry).toBeVisible({ timeout: 15000 });
  const tools = main.locator(".inbox-tools");
  const before = await tools.boundingBox();
  offline = false;
  await retry.click();
  await expect(main.getByText("Nemáte žádná oznámení")).toBeVisible();
  await expect(retry).toBeHidden();
  expect((await tools.boundingBox())?.y).toEqual(before?.y);
});

test("module library keeps one settings rail and opens details over filtered results", async ({
  page,
}) => {
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      json: {
        id: "admin",
        username: "test.admin",
        display_name: "Test Admin",
        active_role: "admin",
        roles: ["admin"],
        permissions: ["school.manage", "profile.self.read"],
        must_change_password: false,
      },
    }),
  );
  await page.route("**/api/v1/system/plugins", (route) =>
    route.fulfill({
      json: {
        core_version: version,
        modules: [
          {
            id: "example",
            title: "Testovací agenda",
            entry: "example.js",
            roles: {},
            role_contexts: {},
            version: "1.0.0",
            requires: [],
          },
        ],
      },
    }),
  );
  await page.goto("/app/settings/system?systemSection=modules");
  const content = page.locator(".ui-settings-content");
  await expect(content.getByRole("heading", { name: "Agendy školy" })).toBeVisible();
  await expect(page.locator(".ui-settings-navigation")).toHaveCount(1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await content.getByRole("button", { name: /Testovací agenda/ }).click();
  await expect(page.getByRole("dialog", { name: "Testovací agenda" })).toBeVisible();
  await page.keyboard.press("Escape");
  await content.getByRole("radio", { name: "Komunita" }).click();
  const search = content.getByRole("searchbox");
  await search.fill("EduPage");
  const result = content.getByRole("button", { name: /EduPage/ });
  await expect(result).toBeVisible();
  for (const width of [1410, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(() => content.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
    await result.click();
    const detail = page.getByRole("dialog", { name: "EduPage" });
    await expect(detail).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(detail).toBeHidden();
    await expect(search).toHaveValue("EduPage");
  }
});

test("account hover keeps the avatar aligned and leaves space around the identity", async ({
  page,
}) => {
  const account = {
    id: "teacher",
    username: "test.teacher",
    display_name: "Test Teacher",
    active_role: "teacher",
    roles: ["teacher"],
    is_active: true,
    must_change_password: false,
    permissions: ["users.manage", "profile.self.read"],
  };
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: account }));
  await page.route("**/api/v1/admin/role-catalog", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/admin/user-directory**", (route) =>
    route.fulfill({ json: { items: [account], total: 1 } }),
  );
  await page.goto("/app/settings/access?section=accounts");
  const button = page.locator(".account-directory button:has(> .ui-profile-preview)");
  await expect(button).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1410, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await button.scrollIntoViewIfNeeded();
    const before = await button.boundingBox();
    await button.hover();
    await expect(button).toHaveAccessibleDescription(/Zobrazit profil/);
    expect(await button.boundingBox()).toEqual(before);
    const gaps = await button.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const inner = el.querySelector(".ui-profile-preview")?.getBoundingClientRect();
      const row = el.closest(".ui-record-row");
      if (!inner || !row) throw new Error("Missing account row or profile");

      return [
        inner.left - box.left,
        box.right - inner.right,
        Number.parseFloat(getComputedStyle(row).paddingLeft),
        box.left - row.getBoundingClientRect().left,
      ] as const;
    });
    expect(gaps[0]).toBeGreaterThan(0);
    expect(gaps[0]).toBeCloseTo(gaps[1], 0);
    expect(gaps[0]).toBeCloseTo(gaps[2], 0);
    expect(gaps[3]).toBeCloseTo(0, 0);
  }
});

test("shell scrollbar stays beside links between overview and account", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/app/settings/profile");
  const rail = page.locator(".app-shell > .app-sidebar");
  const overview = rail.locator(".sidebar-overview");
  await expect(overview.locator("a").first()).toBeVisible();
  await overview.evaluate((home) => {
    const list = home.cloneNode(false) as HTMLElement;
    list.classList.remove("sidebar-overview");
    const link = home.querySelector("a");
    if (!link) throw new Error("Missing overview link");
    for (let i = 0; i < 24; i++) list.append(link.cloneNode(true));
    list.toggleAttribute("data-fade-bottom", true);
    home.after(list);
  });
  const list = rail.locator(".nav-list:not(.sidebar-overview)");
  for (const collapsed of [false, true]) {
    if (collapsed) await rail.locator(".sidebar-toggle").click();
    await expect(rail).toHaveAttribute("data-collapsed", String(collapsed));
    await expect(list).toHaveCSS("mask-image", /linear-gradient.*linear-gradient/);
    await expect
      .poll(() =>
        list.evaluate((el) => {
          const area = el.getBoundingClientRect();
          const previous = el.previousElementSibling?.getBoundingClientRect();
          const next = el.nextElementSibling?.getBoundingClientRect();
          const row = el.querySelector("a")?.getBoundingClientRect();
          return (
            !!previous &&
            !!next &&
            !!row &&
            area.top >= previous.bottom &&
            area.bottom <= next.top &&
            row.right < area.right &&
            Math.abs(row.left - previous.left) < 1 &&
            el.scrollWidth === el.clientWidth
          );
        }),
      )
      .toBe(true);
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(list.locator("a").last()).toBeInViewport({ ratio: 0.99 });
    await list.evaluate((el) => {
      el.scrollTop = 0;
    });
  }
});
