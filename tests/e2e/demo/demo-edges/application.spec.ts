import { expect, test } from "@playwright/test";

import { useDemoSchool } from "../school";

useDemoSchool();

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
