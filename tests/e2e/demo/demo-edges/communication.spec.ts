import { expect, test } from "@playwright/test";

import { useDemoSchool } from "../school";

useDemoSchool();

test("channel and thread share composer and header axes across breakpoints", async ({ page }) => {
  // The demo school seeds a group conversation but no teams. Keep its real messages.
  const response = await page.request.get("/api/v1/communication/conversations?offset=0&limit=50");
  expect(response.ok()).toBeTruthy();
  const chat = (await response.json()).find(
    (row: { display_title?: string; title: string }) =>
      (row.display_title || row.title) === "Organizace projektového dne",
  );
  expect(chat).toBeDefined();
  const team = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Projektový den",
    kind: "project",
    my_role: "owner",
    can_manage: true,
    created_at: chat.created_at,
    created_by: chat.created_by,
    context_date: null,
    group_id: null,
    school_year_id: null,
    subject_id: null,
  };
  await page.route("**/api/v1/communication/teams?*", (route) => route.fulfill({ json: [team] }));
  await page.route(`**/api/v1/communication/teams/${team.id}/channels?*`, (route) =>
    route.fulfill({
      json: [
        {
          id: "00000000-0000-4000-8000-000000000002",
          team_id: team.id,
          name: "Organizace",
          mode: "discussion",
          can_read: true,
          can_write: true,
          conversation_id: chat.id,
          created_at: team.created_at,
          created_by: team.created_by,
        },
      ],
    }),
  );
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
