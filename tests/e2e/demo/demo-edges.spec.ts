import { expect, test } from "@playwright/test";

// Přihlášená česká demo škola s konverzacemi. Relace zůstává mimo repozitář.
const state = process.env.BOD_DEMO_STORAGE_STATE;
test.skip(!state, "Vyžaduje lokální demo relaci v BOD_DEMO_STORAGE_STATE");
test.use({ storageState: state, contextOptions: { reducedMotion: "reduce" }, locale: "cs-CZ" });

test("demo module edges and conversation panels", async ({ page }) => {
  test.setTimeout(150000);
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app");
  const links = page.locator('.app-sidebar a[href^="/app"]');
  await expect(links.filter({ hasText: "Rozvrh" }).first()).toBeVisible();
  const routes = await links.evaluateAll((nodes) =>
    Array.from(new Set(nodes.map((n) => (n as HTMLAnchorElement).pathname))),
  );
  expect(routes).toContain("/app/communication");
  for (const path of new Set([...routes, "/app/notifications"])) {
    await test.step(path, async () => {
      await page.setViewportSize({ width: 1410, height: 820 });
      await page.goto(path);
      const main = page.locator("main.app-main");
      await expect(main).toBeVisible();
      // Průměry mimo obrazovku se načítají až při posunu.
      await expect(main.locator(".ui-skeleton:visible:not(.grading-average-cell *)")).toHaveCount(
        0,
        { timeout: 18000 },
      );
      await expect(main).not.toHaveText("");
      expect(new URL(page.url()).pathname).toBe(path);
      if (path === "/app/communication") {
        await page
          .locator("[data-chat-row] .ui-selection")
          .filter({ hasText: "Organizace projektového dne" })
          .first()
          .click({ timeout: 8000 });
        await page.getByRole("button", { name: "Podrobnosti konverzace" }).click({ timeout: 8000 });
        await expect(page.locator(".communication-context-panel")).toBeVisible();
      }
      await page.evaluate(() => document.fonts.ready);
      for (const [width, corners, density] of [
        [1410, "soft", "standard"],
        [1800, "round", "relaxed"],
        [768, "round", "relaxed"],
        [390, "subtle", "compact"],
        [320, "round", "relaxed"],
      ] as const) {
        await page.setViewportSize({ width, height: 820 });
        await page.evaluate(
          (settings) => Object.assign(document.documentElement.dataset, settings),
          { corners, density },
        );
        await expect
          .poll(
            () =>
              main.evaluate((root, chat) => {
                const issues: string[] = [];
                for (const node of [
                  root,
                  ...root.querySelectorAll(
                    ".ui-context-pane,.ui-filter-surface,.ui-panel-toolbar,.ui-form-grid,.communication-compose-line,.communication-context-panel,.ui-workspace-header",
                  ),
                ]) {
                  if (
                    node.scrollWidth > node.clientWidth + 1 &&
                    !["auto", "scroll"].includes(getComputedStyle(node).overflowX)
                  )
                    issues.push(
                      `${node.className} overflow ${node.scrollWidth - node.clientWidth}`,
                    );
                }
                if (chat) {
                  for (const selector of [
                    ".communication-context-panel",
                    ".communication-thread-layout > .communication-thread > .ui-workspace-header",
                    ".ui-master-detail-navigation[data-docked] .communication-directory",
                  ]) {
                    const panel = root.querySelector(selector);
                    if (!panel?.clientWidth) {
                      if (!selector.includes("navigation")) issues.push(`${selector} missing`);
                      continue;
                    }
                    const radius = parseFloat(getComputedStyle(panel).borderTopRightRadius);
                    if (!radius) continue;
                    const edge = panel.getBoundingClientRect();
                    for (const element of panel.querySelectorAll(
                      ".communication-inbox-search, .ui-choice-group[data-segmented], [data-chat-row], .communication-member",
                    )) {
                      if (!element.clientWidth) continue;
                      const bounds = element.getBoundingClientRect();
                      const inset = [bounds.left - edge.left, edge.right - bounds.right];
                      if (inset.some((value) => Math.abs(value - 13) > 1))
                        issues.push(`${element.className} ${inset.join("/")}`);
                    }
                    const heading = panel.querySelector(".panel-header h2");
                    const avatar = panel.querySelector(".communication-row-identity");
                    if (avatar && heading) {
                      const axis = heading.getBoundingClientRect().left;
                      if (Math.abs(avatar.getBoundingClientRect().left - axis) > 1)
                        issues.push("avatar axis");
                      const menu = panel.querySelector(".communication-row-menu");
                      if (
                        menu &&
                        matchMedia("(hover: hover) and (pointer: fine)").matches &&
                        Math.abs(menu.getBoundingClientRect().left - axis) > 1
                      )
                        issues.push("menu axis");
                    }
                    const action = Array.from(panel.querySelectorAll(".panel-header button"))
                      .filter((b) => b.clientWidth)
                      .sort(
                        (a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right,
                      )[0];
                    if (!action) {
                      issues.push(`${selector} action`);
                      continue;
                    }
                    const box = action.getBoundingClientRect();
                    const gap = radius - parseFloat(getComputedStyle(action).borderTopRightRadius);
                    const offsets = [edge.right - box.right, box.top - edge.top, gap];
                    if (offsets.some((n) => Math.abs(n - 13) > 0.5))
                      issues.push(`${selector} ${offsets.join("/")}`);
                  }
                }
                return issues;
              }, path === "/app/communication"),
            { message: `${path} ${width}`, timeout: 3000 },
          )
          .toEqual([]);
      }
    });
  }
});

test("channel and thread share composer and header axes across breakpoints", async ({ page }) => {
  await page.setViewportSize({ width: 1410, height: 832 });
  await page.goto("/app/communication");
  await page.getByText("Týmy", { exact: true }).first().click();
  await page.locator(".communication-channel-name").first().click();
  const toggle = page.locator("[data-thread-trigger]").first();
  await toggle.click();
  const layout = page.locator(".communication-thread-layout");
  const discussion = layout.locator("aside[data-discussion]");
  await expect(discussion.locator("textarea")).toBeVisible();
  for (const width of [1640, 1410, 443, 390]) {
    await page.setViewportSize({ width, height: 832 });
    await expect(layout).toHaveAttribute("data-split", String(width > 443));
    await expect
      .poll(() =>
        layout.evaluate((root) => {
          if (innerWidth === 443) {
            const box = root.getBoundingClientRect();
            if (box.left < 8 || innerWidth - box.right < 8 || innerHeight - box.bottom < 8)
              return false;
          }
          const axes = (selector: string) => {
            const [channel, thread] = Array.from(root.querySelectorAll(selector), (el) =>
              el.getBoundingClientRect(),
            );
            return (
              channel &&
              thread &&
              Math.abs(channel.top - thread.top) < 1 &&
              Math.abs(channel.bottom - thread.bottom) < 1
            );
          };
          return (
            axes(".ui-workspace-header") &&
            axes(".communication-compose-line") &&
            axes(".communication-compose-line textarea")
          );
        }),
      )
      .toBe(true);
  }
  await expect(discussion).toHaveCSS("width", "390px");
  await discussion.getByRole("button", { name: "Zpět do konverzace" }).click();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("overview widget settings keep the selected controls inside the dialog", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "Přizpůsobit" }).click({ timeout: 20000 });
  const dialog = page.getByRole("dialog", { name: "Upravit přehled" });
  const rows = dialog.locator(".overview-widget-settings");
  const first = rows.first().locator("summary");
  await expect(first).toBeVisible();
  await expect(dialog.locator(".overview-widget-editor:visible")).toHaveCount(0);
  await first.focus();
  await page.keyboard.press("Enter");
  const editor = rows.first().locator(".overview-widget-editor");
  await expect(editor).toBeVisible();
  for (const width of [1410, 320, 768]) {
    await page.setViewportSize({ width, height: 680 });
    await expect
      .poll(() =>
        editor.evaluate((element) => {
          const box = element.closest("dialog")?.getBoundingClientRect();
          if (!box) return false;
          return [...element.querySelectorAll("button, label")].every((control) => {
            const rect = control.getBoundingClientRect();
            return !rect.width || (rect.left >= box.left && rect.right <= box.right);
          });
        }),
      )
      .toBe(true);
  }
  await first.click();
  await expect(editor).toBeHidden();
  await dialog.getByRole("button", { name: "Hotovo" }).click();
  await expect(dialog).toBeHidden();
});

test("direct chat profile and directory controls share a horizontal axis", async ({ page }) => {
  // Soukromý chat simulujeme pouze v odpovědi prohlížeče.
  const title = "Organizace projektového dne";
  await page.route("**/api/v1/communication/conversations?*", async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    for (const row of rows) {
      if ((row.display_title || row.title) !== title) continue;
      row.kind = "direct";
      for (const person of row.participants) {
        person.name = "Jakub Veselý";
        person.username = "test.jakub";
      }
    }
    await route.fulfill({ response, json: rows });
  });
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/communication");
  const directory = page.locator(".communication-directory");
  await directory
    .locator("[data-chat-row] .ui-selection")
    .filter({ hasText: title })
    .first()
    .click({ timeout: 8000 });
  const header = page.locator(".communication-thread > .ui-workspace-header");
  await expect(header.locator(".ui-profile-preview-detail")).toBeVisible({ timeout: 4000 });
  await page.evaluate(() => document.fonts.ready);
  const insets = await directory.evaluate((panel) => {
    const edge = panel.getBoundingClientRect();
    const offsets = (selector: string) => {
      const rect = panel.querySelector(selector)?.getBoundingClientRect();
      if (!rect) throw new Error(selector);
      return [rect.left - edge.left, edge.right - rect.right] as const;
    };
    return [
      offsets(".panel-header h2")[0],
      offsets(".communication-row-identity")[0],
      ...offsets(".communication-inbox-search"),
      ...offsets(".ui-choice-group[data-segmented]"),
    ];
  });
  expect(insets.map(Math.round)).toEqual([21, 21, 13, 13, 13, 13]);
  for (const density of ["standard", "compact", "relaxed"]) {
    await page.evaluate((value) => {
      document.documentElement.dataset.density = value;
    }, density);
    await expect
      .poll(
        async () => {
          const axes = await Promise.all(
            [
              directory.locator(".panel-header h2"),
              directory.locator(".panel-header button:visible").last(),
              header.locator(".ui-avatar"),
              header.locator(".page-actions button:visible").last(),
            ].map((node) =>
              node.evaluate((el) => {
                const box = el.getBoundingClientRect();
                return box.top + box.height / 2;
              }),
            ),
          );
          return Math.max(...axes) - Math.min(...axes);
        },
        { message: density, timeout: 2500 },
      )
      .toBeLessThanOrEqual(0.5);
  }
});

test("resting surfaces use one outline across themes and contrast modes", async ({ page }) => {
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/communication");
  const directory = page.locator(".communication-directory");
  await directory
    .locator("[data-chat-row] .ui-selection")
    .filter({ hasText: "Organizace projektového dne" })
    .first()
    .click();
  await page.getByRole("button", { name: "Podrobnosti konverzace" }).click();
  await expect(page.locator(".communication-context-panel")).toBeVisible();
  for (const theme of ["light", "dark"])
    for (const highContrast of ["false", "true"]) {
      await page.evaluate(
        ({ theme, highContrast }) => {
          const root = document.documentElement;
          Object.assign(root.dataset, { theme, highContrast });
          root.classList.toggle("dark", theme === "dark");
        },
        { theme, highContrast },
      );
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const style = (selector: string, pseudo?: string) => {
                const node = document.querySelector(selector);
                if (!node) throw new Error(selector);
                return getComputedStyle(node, pseudo);
              };
              const header = style(".communication-thread > .ui-workspace-header");
              const composer = style(".communication-compose-line");
              const color = header.borderTopColor;
              return [
                header.borderTopWidth === "1px",
                composer.borderTopWidth === "1px",
                composer.borderTopColor === color,
                style(".app-sidebar").boxShadow.includes(color),
                ...[".communication-directory", ".communication-context-panel"].map((selector) => {
                  const shadow = style(selector, "::after").boxShadow;
                  return (
                    shadow.includes(color) &&
                    shadow.includes("inset") &&
                    shadow.includes("0px 0px 0px 1px")
                  );
                }),
              ];
            }),
          { message: theme + highContrast },
        )
        .toEqual([true, true, true, true, true, true]);
    }
});

test("substitution filters share the desktop axis and fit small screens", async ({ page }) => {
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/timetable");
  await expect(
    page.locator("main").getByText("Rozvrh", { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  const tab = page.getByText("Suplování", { exact: true }).filter({ visible: true }).first();
  test.skip(!(await tab.isVisible()), "Vyžaduje správu suplování");
  await tab.click();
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

test("teacher request search can be cleared on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/timetable");
  await expect(
    page.locator("main").getByText("Rozvrh", { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  const tab = page.getByText("Moje požadavky", { exact: true }).filter({ visible: true }).first();
  test.skip(!(await tab.isVisible()), "Vyžaduje učitele");
  await tab.click();
  await page.getByText("Návrhy změn", { exact: true }).filter({ visible: true }).first().click();
  await page.setViewportSize({ width: 320, height: 680 });
  const search = page.locator(".ui-pane-filters input[type=search]");
  await expect(
    page.getByText("Navrhnout změnu", { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.locator("main .ui-skeleton:visible")).toHaveCount(0);
  test.skip(!(await search.isVisible()), "Vyžaduje hodiny ve zvoleném období");
  await search.fill("xyz-neexistuje");
  await page
    .getByRole("button", { name: "Vymazat hledání", exact: true })
    .last()
    .click({ timeout: 4000 });
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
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
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.goto("/app/timetable");
  const visible = (text: string) =>
    page.getByText(text, { exact: true }).filter({ visible: true }).first();
  await expect(visible("Rozvrh")).toBeVisible();
  const planning = visible("Tvorba rozvrhu");
  test.skip(!(await planning.isVisible()), "Vyžaduje správu rozvrhu");
  await planning.click();
  await visible("Sestavení").click();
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
  await visible("2. Sestavení").click({ timeout: 4000 });
  await visible("3. Kontrola a vydání").click({ timeout: 4000 });
  await expect(page).toHaveURL(/step=review/);
  await visible("3. Kontrola a vydání").click({ timeout: 4000 });
  await visible("2. Sestavení").click({ timeout: 4000 });
  await expect(canvas).toBeVisible();
});

test("activity checkbox filters keep their own surface and keyboard target", async ({ page }) => {
  const positions = new Map<number, number[]>();
  for (const [area, name] of [
    ["live", "Včetně ukončených"],
    ["quizzes", "Včetně archivu"],
  ] as const) {
    await page.setViewportSize({ width: 1410, height: 740 });
    await page.goto(`/app/assignments?assignmentArea=${area}`);
    const toolbar = page.locator(".ui-panel-toolbar").filter({ hasText: name });
    await expect(toolbar).toBeVisible();
    const fields = toolbar.locator(".checkbox-field");
    await expect(fields.first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1410, 826, 716, 690, 640, 540, 500, 390, 360, 320]) {
      await page.setViewportSize({ width, height: 740 });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      const edges = await toolbar.evaluate((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        return [top, bottom].map(Math.round);
      });
      if (area === "live") positions.set(width, edges);
      else expect(edges, String(width)).toEqual(positions.get(width));
      expect(edges[0]).toBeLessThan(180);
      for (const field of await fields.all()) {
        const geometry = await field.evaluate((label) => {
          const rect = label.getBoundingClientRect();
          const style = getComputedStyle(label);
          const previous = label.previousElementSibling?.getBoundingClientRect();
          if (!previous) throw new Error("Missing preceding filter");
          return {
            left: parseFloat(style.paddingLeft),
            right: parseFloat(style.paddingRight),
            edge: rect.right,
            height: rect.height,
            bg: style.backgroundColor,
            gap: Math.max(rect.left - previous.right, rect.top - previous.bottom),
          };
        });
        expect(geometry.left).toBeGreaterThanOrEqual(8);
        expect(geometry.left).toBe(geometry.right);
        expect(geometry.gap).toBeGreaterThan(0);
        expect(geometry.edge).toBeLessThanOrEqual(width);
        expect(geometry.height).toBeGreaterThanOrEqual(44);
        expect(geometry.bg).not.toBe("rgba(0, 0, 0, 0)");
      }
    }
    for (const field of await fields.all()) {
      const input = field.getByRole("checkbox");
      await field.locator("span").last().click();
      await expect(input).toBeChecked();
      await input.press("Space");
      await expect(input).not.toBeChecked();
    }
  }
});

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
      return route.fulfill({ json: { ...plan, status: "completed" } });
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
  await expect(dialog.locator('.ui-form-grid[data-layout="filters"] > .ui-field')).toHaveCount(4);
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

test("room directory keeps filters usable with enlarged text and restores the building context", async ({
  page,
}) => {
  test.setTimeout(80000);
  await page.goto("/app/rooms?evidence=rooms");
  const search = page.getByRole("searchbox", { name: "Najít učebnu" });
  await expect(search).toBeVisible({ timeout: 18000 });
  const create = page.getByRole("button", { name: "Nová učebna" });
  const filters = page.getByRole("button", { name: "Typ a kapacita" });
  for (const width of [1280, 400, 320]) {
    await page.setViewportSize({ width, height: 820 });
    for (const font of [16, 32]) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = `${size}px`;
      }, font);
      await expect
        .poll(() =>
          create.evaluate((el) => {
            const menu = el.nextElementSibling;
            return (
              menu && el.getBoundingClientRect().height === menu.getBoundingClientRect().height
            );
          }),
        )
        .toBeTruthy();
      await expect
        .poll(() => search.evaluate((el) => el.getBoundingClientRect().width >= 130))
        .toBeTruthy();
      await expect
        .poll(() =>
          page.locator(".room-filter-bar").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        )
        .toBeTruthy();
    }
  }
  await search.fill("D201");
  await filters.click();
  const capacity = page.getByRole("spinbutton", { name: "Kapacita alespoň" });
  await capacity.fill("20");
  await filters.click();
  await expect(capacity).toBeHidden();
  await expect(page.getByText("Kapacita alespoň 20")).toBeVisible();
  await page.getByRole("button", { name: "Zrušit typ a kapacitu" }).click();
  await expect(search).toHaveValue("D201");
  await expect(search).toBeFocused();
  await filters.click();
  await expect(capacity).toHaveValue("");
  await page.goto("/app/rooms?evidence=buildings");
  await page.getByRole("button", { name: /Otevřít učebnu D201/ }).click({ timeout: 15000 });
  const detail = page.getByRole("dialog", { name: /D201.*Matematika/ });
  await expect(detail.getByRole("button", { name: "Ověřit dostupnost" })).toBeVisible({
    timeout: 12000,
  });
  await expect(detail.getByText("Hlavní budova, První patro")).toBeVisible();
  await detail.getByRole("button", { name: "Zpět na budovy" }).click();
  await expect(detail).toBeHidden();
  await expect(page.getByRole("button", { name: /Otevřít učebnu D201/ })).toBeVisible();
});

test("room finder preserves the search across results, room detail and return", async ({
  page,
}) => {
  test.setTimeout(80000);
  await page.setViewportSize({ width: 400, height: 820 });
  await page.goto("/app/rooms?evidence=rooms");
  await page.getByRole("button", { name: "Najít volnou učebnu" }).click({ timeout: 18000 });
  const finder = page.getByRole("dialog", { name: "Najít dostupnou učebnu" });
  const code = finder.getByRole("searchbox", { name: "Název nebo kód učebny" });
  await code.fill("D201");
  const period = finder.getByRole("button", { name: /^Termín:/ });
  await period.click();
  await page.getByRole("button", { name: "Odteď 90 min" }).click();
  await page.getByRole("button", { name: "Potvrdit termín" }).click();
  const interval = await period.innerText();
  await finder.getByText("Pouze ověřeně dostupné učebny").click();
  await finder.getByRole("button", { name: "Najít učebnu" }).click();
  const results = page.getByRole("dialog", { name: "Výsledky hledání" });
  const adjust = results.locator(".dialog-footer").getByRole("button", { name: "Upravit hledání" });
  await expect(adjust).toBeInViewport();
  await results.getByRole("button", { name: /^D201 Matematika/ }).click({ timeout: 15000 });
  const detail = page.getByRole("dialog", { name: /D201.*Matematika/ });
  await expect(detail.getByRole("button", { name: /^Termín:/ })).toHaveText(interval);
  await page.getByRole("button", { name: "Zpět na výsledky" }).click();
  await expect(adjust).toBeInViewport();
  await adjust.click();
  await expect(code).toHaveValue("D201");
  await expect(
    finder.getByRole("checkbox", { name: "Pouze ověřeně dostupné učebny" }),
  ).not.toBeChecked();
});

test("building directory aligns floors, searches rooms and scopes floor actions", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.route("**/api/v1/rooms/buildings?*", async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    await route.fulfill({
      response,
      json: [
        ...rows,
        { ...rows[0], id: "second-building", code: "Z", name: "Vedlejší budova", address: null },
      ],
    });
  });
  await page.goto("/app/rooms?evidence=buildings");
  const buildings = page.locator(".campus-building");
  const main = buildings.filter({ hasText: "Hlavní budova" });
  await expect(main).toBeVisible({ timeout: 18000 });
  const other = buildings.filter({ hasText: "Vedlejší budova" });
  await expect(other.getByText("Do této budovy přidejte první patro.")).toBeVisible();
  for (const width of [1410, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    for (const font of [16, 32]) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = `${size}px`;
      }, font);
      await expect
        .poll(() =>
          main.evaluate((el) => {
            const title = el.querySelector("h2");
            const floor = el.querySelector(".campus-level-heading");
            return (
              !!title &&
              !!floor &&
              Math.abs(title.getBoundingClientRect().left - floor.getBoundingClientRect().left) <
                1 &&
              el.scrollWidth <= el.clientWidth + 1
            );
          }),
        )
        .toBeTruthy();
    }
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "16px";
  });
  await other.getByRole("button", { name: "Přidat patro" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  const search = page.getByRole("searchbox", { name: "Budova, patro, učebna" });
  await search.fill("pocitacova");
  await expect(other).toBeHidden();
  await expect(main.getByRole("button", { name: /Otevřít učebnu/ })).toHaveCount(1);
  await expect(main.getByRole("button", { name: /Otevřít učebnu D204/ })).toBeVisible();
  await search.fill("zxy987");
  await expect(buildings).toHaveCount(0);
});

test("room booking checks the finder interval before accepting a reservation", async ({ page }) => {
  test.setTimeout(80000);
  const resource = "00000000-0000-4000-8000-000000000001";
  let room: { id: string };
  let start = "";
  let end = "";
  let submitted: unknown;
  await page.route("**/api/v1/reservations", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    submitted = route.request().postDataJSON();
    await route.fulfill({ json: { id: resource } });
  });
  await page.route("**/api/v1/rooms/availability?*", async (route) => {
    if (!room) [room] = await (await route.fetch()).json();
    const params = new URL(route.request().url()).searchParams;
    start ||= params.get("starts_at") ?? "";
    end ||= params.get("ends_at") ?? "";
    await route.fulfill({ json: [{ ...room, status: "available", reasons: [] }] });
  });
  await page.route("**/api/v1/reservations/resources?*", (route) =>
    route.fulfill({
      json: [
        {
          id: resource,
          kind: "room",
          name: "D201 – Matematika",
          room_id: room.id,
          is_active: true,
          capacity: 1,
        },
      ],
    }),
  );
  let verified = false;
  await page.route("**/api/v1/reservations/resources/*/availability?*", (route) =>
    route.fulfill({
      json: {
        available: true,
        verified,
        reasons: [],
        requested_quantity: 1,
        available_quantity: 1,
      },
    }),
  );
  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto("/app/rooms?evidence=rooms");
  await page.getByRole("button", { name: "Najít volnou učebnu" }).click({ timeout: 18000 });
  page.setDefaultTimeout(10000);
  const finder = page.getByRole("dialog", { name: "Najít dostupnou učebnu" });
  await finder.getByRole("searchbox", { name: "Název nebo kód učebny" }).fill("D201");
  await page.getByRole("button", { name: /^Termín:/ }).click();
  await page.getByRole("button", { name: "Odteď 90 min" }).click();
  await page.getByRole("button", { name: "Potvrdit termín" }).click();
  await page.getByText("Pouze ověřeně dostupné učebny").click();
  await page.getByRole("button", { name: "Najít učebnu" }).click();
  await page
    .getByRole("dialog", { name: "Výsledky hledání" })
    .getByRole("button", { name: /^D201 Matematika/ })
    .click();
  await page
    .getByRole("dialog", { name: /D201.*Matematika/ })
    .getByRole("button", { name: "Rezervovat", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: /Rezervovat D201/ });
  await dialog.getByLabel("Účel rezervace").fill(" Konzultace ");
  const save = dialog.getByRole("button", { name: "Rezervovat tento termín" });
  await expect(dialog.getByText("Dostupnost není plně ověřena")).toBeVisible();
  await expect(dialog.getByText("Učebna je volná")).toHaveCount(0);
  await expect(save).toBeDisabled();
  verified = true;
  await dialog.getByRole("radio", { name: "45 minut" }).click();
  await expect(save).toBeEnabled();
  await dialog.getByRole("radio", { name: "90 minut" }).click();
  await expect(save).toBeEnabled();
  for (const width of [1410, 320]) {
    await page.setViewportSize({ width, height: 730 });
    await expect(save).toBeInViewport();
    await expect
      .poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
  }
  await save.click();
  await expect
    .poll(() => submitted)
    .toMatchObject({
      resource_id: resource,
      quantity: 1,
      purpose: "Konzultace",
      starts_at: start,
      ends_at: end,
    });
  expect(Date.parse(end) - Date.parse(start)).toBe(90 * 60000);
  await expect(dialog).toBeHidden();
  await page.unrouteAll({ behavior: "wait" });
});

test("overview widget order and format survive reload and keyboard focus follows edits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/app");
  const open = page.getByRole("button", { name: "Přizpůsobit" });
  await open.click({ timeout: 20000 });
  const dialog = page.getByRole("dialog", { name: "Upravit přehled" });
  const rows = dialog.locator(".overview-widget-settings");
  const initial = await rows.count();
  const first = rows.first().locator("summary strong");
  const title = await first.innerText();
  await rows.first().locator("summary").click();
  const format = rows.first().getByRole("radiogroup", { name: "Zobrazení" });
  const option = format.getByRole("radio", { checked: false }).first();
  const name = await option.getAttribute("aria-label");
  await option.focus();
  await page.keyboard.press("Space");
  await rows
    .first()
    .getByRole("button", { name: /Posunout níž/ })
    .click();
  const moved = rows.nth(1).locator("summary");
  await expect(moved).toBeFocused();
  await expect(moved).toBeInViewport();
  await expect(moved.locator("strong")).toHaveText(title);
  await dialog.getByRole("combobox", { name: "Přidat widget" }).click();
  await page.getByRole("option").last().click();
  await expect(rows).toHaveCount(initial + 1);
  await expect(rows.last().locator("summary")).toBeFocused();
  await expect(rows.last().locator(".overview-widget-editor")).toBeVisible();
  await rows
    .last()
    .getByRole("button", { name: /Odebrat widget/ })
    .click();
  await expect(rows).toHaveCount(initial);
  await expect(rows.last().locator("summary")).toBeFocused();
  await dialog.getByRole("button", { name: "Hotovo" }).click();
  await page.setViewportSize({ width: 1410, height: 820 });
  await page.reload();
  await open.click();
  await expect(moved.locator("strong")).toHaveText(title);
  await moved.click();
  await expect(
    rows
      .nth(1)
      .getByRole("radiogroup", { name: "Zobrazení" })
      .getByRole("radio", { checked: true }),
  ).toHaveAttribute("aria-label", name ?? "");
});

test("room types remain accessible after the create action", async ({ page }) => {
  await page.goto("/app/rooms");
  const bar = page.locator(".room-filter-bar");
  const menu = bar.getByRole("button", { name: "Správa učeben", exact: true });
  const create = bar.locator("[data-create]");
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await expect(menu).toBeVisible();
    await expect(create).toBeVisible();
    const bounds = await menu.boundingBox();
    const button = await create.boundingBox();
    if (!bounds || !button) throw new Error("Missing room actions");
    expect(bounds.x).toBeGreaterThanOrEqual(button.x + button.width - 1);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await menu.click();
    await page.getByText("Typy učeben", { exact: true }).first().click();
    const dialog = page.getByRole("dialog").filter({ hasText: "Typy učeben" }).first();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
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
