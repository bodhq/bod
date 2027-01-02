import { expect, test } from "@playwright/test";

const state = process.env.BOD_TEACHER_STORAGE_STATE ?? process.env.BOD_DEMO_STORAGE_STATE;
test.skip(!state, "Vyžaduje relaci učitele demo školy.");
test.use({ storageState: state, contextOptions: { reducedMotion: "reduce" }, locale: "cs-CZ" });

test("Živá aktivita – příprava a projekce v úzkém i širokém okně", async ({ page }) => {
  const session = {
    id: "review1",
    title: "Kvíz na zkoušku",
    status: "lobby",
    question_index: -1,
    join_code: "ABCD1234",
    revision: "1",
    participant_count: 16,
    response_count: 0,
    question_count: 4,
  };
  await page.route("**/api/v1/activities/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      json: path.endsWith("/catalog")
        ? {
            items: path.endsWith("/live/catalog")
              ? [
                  {
                    ...session,
                    created_at: "2026-12-29T10:00:00Z",
                    lesson_occurrence_id: null,
                    channel_id: null,
                  },
                ]
              : [],
            has_more: false,
          }
        : path.endsWith("/host")
          ? { ...session, session, allowed_actions: ["open", "finish"] }
          : session,
    });
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/app/assignments?assignmentArea=live");
  const row = page.getByRole("button", { name: /Kvíz na zkoušku/ });
  await expect(row).toBeVisible();
  await row.press("Enter");
  const stage = page.locator(".live-stage");
  await expect(stage.getByText(session.join_code)).toBeVisible();
  const layers = stage.locator(".live-camera span");
  await expect(layers).toHaveCount(8);
  const stack = await layers.evaluateAll((nodes) =>
    nodes.map((node) => ({
      transform: getComputedStyle(node).transform,
      motion: getComputedStyle(node).animationName,
    })),
  );
  expect(new Set(stack.map((layer) => layer.transform)).size).toBe(8);
  expect(stack.every((layer) => layer.motion === "none")).toBe(true);
  await stage.getByRole("button", { name: "60 s", exact: true }).click();
  await expect(stage.getByRole("spinbutton")).toHaveValue("60");
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await stage.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
      1,
    );
    const start = stage.getByRole("button", { name: "Otevřít první otázku" });
    await start.scrollIntoViewIfNeeded();
    await expect(start).toBeInViewport({ ratio: 0.95 });
  }
  await page.keyboard.press("Escape");
  await expect(stage).toHaveCount(0);
  await page.getByRole("button", { name: "Vytvořit živou aktivitu" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("Automatické kolo projde jednou přes uzavření a výsledek až do finále", async ({ page }) => {
  test.setTimeout(80000);
  const actions: string[] = [];
  const phases: Record<string, string> = {
    open: "open",
    close: "closed",
    reveal: "revealed",
    finish: "completed",
  };
  const allowed: Record<string, string[]> = {
    lobby: ["start", "open", "finish"],
    open: ["close"],
    closed: ["reveal", "finish"],
    revealed: ["finish"],
    completed: [],
  };
  let index = -1;
  let status = "lobby",
    deadline = "";
  await page.route("**/api/v1/activities/**", (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path.endsWith("/control")) {
      const body = req.postDataJSON();
      expect(body.expected_revision).toBe(String(actions.length + 1));
      actions.push(body.action);
      const phase = phases[body.action];
      if (!phase) throw new Error(body.action);
      status = phase;
      if (status === "open") {
        index++;
        deadline = new Date(
          Date.now() + (index ? 1800 : body.duration_seconds * 1000),
        ).toISOString();
      }
    }
    const session = {
      id: "round1",
      title: "Test",
      status,
      question_index: index,
      join_code: "ABCD1234",
      revision: String(actions.length + 1),
      participant_count: 3,
      response_count: index ? 1 : 3,
      question_count: 2,
      question_closes_at: deadline,
      question: { prompt: "2 + 2", options: ["3", "4"] },
      leaderboard: [{ student_id: "one", name: "Adam", points: 100 }],
      response_distribution: status === "revealed" ? { "4": 3 } : null,
    };
    return route.fulfill({
      json: path.endsWith("/catalog")
        ? { items: [], has_more: false }
        : path.endsWith("/host")
          ? {
              ...session,
              session,
              allowed_actions:
                status === "revealed" && index === 0 ? ["open", "finish"] : allowed[status],
            }
          : session,
    });
  });
  await page.goto("/app/assignments?assignmentArea=live&liveSession=round1");
  await page.getByRole("button", { name: "Spustit automaticky" }).click();
  await page.getByRole("button", { name: "Zrušit odpočet" }).click();
  await expect(page.getByRole("button", { name: "Spustit automaticky" })).toBeVisible();
  await page.waitForTimeout(3200);
  expect(actions).toEqual([]);
  await page.getByRole("button", { name: "Spustit automaticky" }).click();
  await expect(page.locator(".live-standings")).toBeVisible({ timeout: 24000 });
  await expect
    .poll(() => actions.join(","), { timeout: 46000 })
    .toBe("open,close,reveal,open,close,reveal,finish");
});

test("Volba archivu má vlastní odsazení a drží se v liště", async ({ page }) => {
  await page.goto("/app/assignments?assignmentArea=quizzes");
  const field = page
    .locator(".ui-panel-toolbar .checkbox-field")
    .filter({ hasText: "Včetně archivu" });
  await expect(field).toBeVisible();
  for (const width of [1410, 390, 320]) {
    await page.setViewportSize({ width, height: 740 });
    const layout = await field.evaluate((label) => {
      const style = getComputedStyle(label);
      const box = label.getBoundingClientRect();
      return { inset: parseFloat(style.paddingInlineEnd), size: box.height, edge: box.right };
    });
    expect(layout.inset).toBeGreaterThanOrEqual(8);
    expect(layout.size).toBeGreaterThanOrEqual(44);
    expect(layout.edge).toBeLessThanOrEqual(width);
  }
  await field.click();
  await expect(field.getByRole("checkbox")).toBeChecked();
});
