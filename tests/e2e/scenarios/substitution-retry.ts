// Only for disposable Czech demo schools. The correction leaves an audit history.
import fs from "node:fs/promises";

import { chromium, expect, type Page, webkit } from "@playwright/test";

import { signIn } from "./workflow-helpers";

type Credentials = { username: string; password: string };

type ScheduleRow = Record<string, unknown> & {
  timetable_entry_id: string;
  scheduled_date: string;
  teacher_id?: string;
  teacher_name?: string;
  subject_id?: string;
  group_id?: string;
  starts_at?: string;
  ends_at?: string;
  room_id?: string;
  room_code?: string;
  original_room_id?: string;
  change_type?: string | null;
  unresolved_reasons?: string[];
};

async function main() {
  const [flag, file, engine = "chromium"] = process.argv.slice(2);
  if (flag !== "--disposable" || !file || !["chromium", "webkit"].includes(engine))
    throw new Error(
      "Usage: node tests/e2e/scenarios/substitution-retry.ts --disposable access.json [chromium|webkit]",
    );
  const fixture = JSON.parse(await fs.readFile(file, "utf8"));
  const { origin: baseURL, date } = fixture;
  if (
    !/^http:\/\/(localhost|127\.0\.0\.1):[0-9]+$/.test(baseURL) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  )
    throw new Error("Expected local demo origin and ISO date");
  const tomorrow = new Date(date);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const browser = await (engine === "webkit" ? webkit : chromium).launch();
  const account = async (credentials: Credentials) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1410, height: 840 },
      reducedMotion: "reduce",
      locale: "cs-CZ",
    });
    const page = await context.newPage();
    await signIn(page, credentials);
    return page;
  };
  try {
    const p = await account(fixture.admin);
    const student = await account(fixture.student);
    const teacher = await account(fixture.teacher);
    const identity = async (page: Page) => {
      const response = await page.request.get("/api/v1/auth/me");
      expect(response.ok()).toBe(true);
      return response.json();
    };
    const [manager, pupil, instructor] = await Promise.all([
      identity(p),
      identity(student),
      identity(teacher),
    ]);
    expect(new Set([manager.id, pupil.id, instructor.id]).size).toBe(3);
    expect(pupil.active_role).toBe("student");
    expect(instructor.active_role).toBe("teacher");
    const schedule = async (page: Page): Promise<ScheduleRow[]> => {
      const response = await page.request.get("/api/v1/timetable/schedule", {
        params: { date_from: date, date_to: tomorrow.toISOString().slice(0, 10) },
      });
      expect(response.ok()).toBe(true);
      return response.json();
    };
    const key = (row: ScheduleRow) => `${row.timetable_entry_id}:${row.scheduled_date}`;
    const [original, teaching, all] = await Promise.all([
      schedule(student),
      schedule(teacher),
      schedule(p),
    ]);
    const lesson = original.find(
      (l) =>
        l.scheduled_date === date &&
        l.teacher_id === instructor.id &&
        l.room_id &&
        l.room_code &&
        !l.change_type &&
        teaching.some((row) => key(row) === key(l) && !row.change_type),
    );
    if (!lesson) throw new Error("No unchanged lesson shared by this teacher and student");
    const busy = all.filter((l) => l.starts_at === lesson.starts_at);
    const clash = busy.find((l) => l.room_code && l.room_id !== lesson.room_id);
    const free = all.find(
      (l) => l.room_id && l.room_code && !busy.some((r) => r.room_id === l.room_id),
    );

    const checkSchedule = async (page: Page, baseline: ScheduleRow[], room: ScheduleRow) => {
      const rows = await schedule(page);
      expect(rows.map(key).sort()).toEqual(baseline.map(key).sort());
      const target = rows.filter((row) => key(row) === key(lesson));
      expect(target).toHaveLength(1);
      const currentTarget = target[0];
      if (!currentTarget) throw new Error("Missing target lesson");
      expect(currentTarget).toMatchObject({
        teacher_id: instructor.id,
        subject_id: lesson.subject_id,
        group_id: lesson.group_id,
        starts_at: lesson.starts_at,
        ends_at: lesson.ends_at,
        room_id: room.room_id,
        room_code: room.room_code,
      });
      for (const row of rows) {
        if (key(row) === key(lesson)) continue;
        const before = baseline.find((item) => key(item) === key(row));
        for (const field of [
          "teacher_id",
          "subject_id",
          "group_id",
          "starts_at",
          "ends_at",
          "room_id",
          "change_type",
        ])
          expect(row[field]).toBe(before?.[field]);
      }
      await page.goto(`/app/timetable?scheduleView=week&den=${date}`);
      const card = page.locator(`[data-lesson-id="${key(lesson)}"]:visible`);
      await expect(card).toHaveCount(1, { timeout: 15000 });
      await expect(card.locator(".timetable-context-room")).toHaveText(room.room_code ?? "");
      await page.goto(`/app/timetable?scheduleView=day&den=${date}`);
      await expect(card).toBeVisible({ timeout: 15000 });
      const notice = card.locator(".timetable-agenda-change").filter({ hasText: "Změna učebny" });
      if (room.room_id !== lesson.room_id) {
        expect(currentTarget.change_type).toBe("modified");
        expect(currentTarget.original_room_id).toBe(lesson.room_id);
        await expect(notice).toBeVisible();
        await expect(notice.locator('.timetable-agenda-values > [aria-hidden="true"]')).toHaveText(
          room.room_code ?? "",
        );
      } else {
        await expect(notice).toHaveCount(0);
        await expect(card.locator(".timetable-context-room")).toHaveText(lesson.room_code ?? "");
      }
      return currentTarget.change_type;
    };
    const current = async (room: ScheduleRow) => {
      const [studentChange, teacherChange] = await Promise.all([
        checkSchedule(student, original, room),
        checkSchedule(teacher, teaching, room),
      ]);
      expect(teacherChange).toBe(studentChange);
    };
    const editor = (page: Page) => {
      page.setDefaultTimeout(7500);
      const go = async () => {
        await page.goto(
          `/app/timetable?view=changes&changesTab=lessons&changesFrom=${date}&focusLesson=${lesson.timetable_entry_id}:${date}`,
        );
        await page.locator(".substitution-lesson").first().waitFor({ timeout: 30000 });
        const checkbox = page.locator(".substitution-lesson");
        await expect(checkbox).toHaveCount(1);
        await checkbox.click();
        await page.getByRole("button", { name: "Upravit hodiny" }).click();
      };
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const change = async (code: string, name = "Náhradní učebna") => {
        await page.getByRole("combobox", { name }).click();
        await page.getByRole("option", { name: code, exact: true }).click();
        await button("Zkontrolovat změnu").click();
      };
      return { go, change, button };
    };
    const { go, change, button } = editor(p);
    if (fixture.substitute) {
      const substitute = await account(fixture.substitute);
      const replacement = await identity(substitute);
      expect(replacement.active_role).toBe("teacher");
      expect(new Set([manager.id, pupil.id, instructor.id, replacement.id]).size).toBe(4);
      const extra = await schedule(substitute);
      const candidate = all.find((row) => row.teacher_id === replacement.id);
      if (
        !candidate?.teacher_name ||
        !lesson.teacher_name ||
        busy.some((row) => row.teacher_id === replacement.id)
      )
        throw new Error("Choose an available teacher with a named lesson in this schedule");
      const other = (rows: ScheduleRow[]) =>
        rows.filter((row) => key(row) !== key(lesson)).sort((a, b) => key(a).localeCompare(key(b)));
      const verify = async (
        page: Page,
        baseline: ScheduleRow[],
        assigned: boolean,
        changed: boolean,
      ) => {
        const rows = await schedule(page);
        expect(other(rows)).toEqual(other(baseline));
        const target = rows.filter((row) => key(row) === key(lesson));
        expect(target).toHaveLength(assigned ? 1 : 0);
        const expected = changed ? candidate : lesson;
        if (assigned) {
          expect(target[0]).toMatchObject({
            teacher_id: expected.teacher_id,
            original_teacher_id: instructor.id,
            teacher_name: expected.teacher_name,
            subject_id: lesson.subject_id,
            group_id: lesson.group_id,
            starts_at: lesson.starts_at,
            ends_at: lesson.ends_at,
            room_id: lesson.room_id,
          });
        }
        await page.goto(`/app/timetable?scheduleView=day&den=${date}`);
        await expect(page.locator(".schedule-controls")).toBeVisible({ timeout: 15000 });
        const card = (row: ScheduleRow) => page.locator(`[data-lesson-id="${key(row)}"]:visible`);
        // Verify a neighbouring lesson has rendered before asserting absence.
        if (!assigned) {
          const neighbour = other(rows).find((row) => row.scheduled_date === date);
          if (!neighbour) throw new Error("Need another visible lesson on this day");
          await expect(card(neighbour)).toBeVisible({ timeout: 15000 });
          await expect(card(lesson)).toHaveCount(0);
          return;
        }
        await expect(card(lesson)).toBeVisible({ timeout: 15000 });
        const notice = card(lesson)
          .locator(".timetable-agenda-change")
          .filter({ hasText: "Suplování" });
        if (changed) {
          await expect(notice).toBeVisible();
          await expect(
            notice.locator('.timetable-agenda-values > [aria-hidden="true"]'),
          ).toHaveText(expected.teacher_name ?? "");
        } else await expect(notice).toHaveCount(0);
      };
      const check = (changed: boolean) =>
        Promise.all([
          verify(student, original, true, changed),
          verify(teacher, teaching, !changed, changed),
          verify(substitute, extra, changed, changed),
        ]);
      const preview = async (name: string) => {
        await go();
        await change(name, "Náhradní učitel");
        await expect(button("Potvrdit změnu")).toBeEnabled();
      };
      const commit = async () => {
        const [response] = await Promise.all([
          p.waitForResponse("**/api/v1/timetable/lesson-changes/batch-command"),
          button("Potvrdit změnu").click(),
        ]);
        expect(response.status()).toBe(200);
        await expect(button("Potvrdit změnu")).toHaveCount(0);
      };
      const verifyManager = async (assigned: string, unavailable: boolean) => {
        const rows = await schedule(p);
        expect(other(rows)).toEqual(other(all));
        const affected = rows.filter((row) => key(row) === key(lesson));
        expect(affected).toHaveLength(1);
        expect(affected[0]?.teacher_id).toBe(assigned);
        expect(affected[0]?.unresolved_reasons).toEqual(unavailable ? ["teacher_unavailable"] : []);
      };
      await verifyManager(instructor.id, false);
      const endpoint = "/api/v1/timetable/teacher-unavailability";
      const headers = { Origin: baseURL, "X-Requested-With": "bod" };
      const created = await p.request.post(endpoint, {
        headers,
        data: { teacher_id: instructor.id, starts_at: lesson.starts_at, ends_at: lesson.ends_at },
      });
      expect(created.status()).toBe(201);
      const { id } = await created.json();
      expect(id).toBeTruthy();
      try {
        await verifyManager(instructor.id, true);
        await preview(candidate.teacher_name);
        await check(false);
        console.log("absence confirmed and teacher preview hidden");
        await commit();
        await verifyManager(replacement.id, false);
        await check(true);
        console.log("reassignment verified");
      } finally {
        const removed = await p.request.delete(`${endpoint}/${id}`, { headers });
        expect(removed.status()).toBe(204);
        // Re-read after the write, including when a UI assertion timed out.
        const actual = (await schedule(p)).find((row) => key(row) === key(lesson));
        if (actual?.teacher_id === replacement.id) {
          await preview(lesson.teacher_name);
          await commit();
        }
        await verifyManager(instructor.id, false);
        await check(false);
        console.log("absence removed and original teacher restored");
      }
      return;
    }
    if (!clash || !free) throw new Error("Need both a conflicting and an available room");
    await current(lesson);
    const second = await p.context().newPage();
    const competing = editor(second);
    await competing.go();
    await competing.change(free.room_code ?? "");
    await expect(competing.button("Potvrdit změnu")).toBeEnabled();
    await go();
    await change(clash.room_code ?? "");
    await p
      .getByText(/Učebna je ve stejnou dobu obsazená/)
      .first()
      .waitFor();
    await expect(button("Potvrdit změnu")).toHaveCount(0);
    await current(lesson);
    console.log("collision blocked");
    await button("Upravit změnu").click();
    await change(free.room_code ?? "");
    await current(lesson);
    console.log("teacher and student unchanged before confirmation");
    const requests: { command_id?: string }[] = [],
      responses: { changes: unknown[] }[] = [];
    await p.route("**/api/v1/timetable/lesson-changes/batch-command", async (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      const res = await route.fetch();
      expect(res.status()).toBe(200);
      responses.push(await res.json());
      // Discard the first response only after the actual command committed.
      if (requests.length === 1) return route.abort("connectionreset");
      await route.fulfill({ response: res });
    });
    await button("Potvrdit změnu").click();
    await expect.poll(() => responses.length).toBe(1);
    try {
      await current(free);
      await button("Potvrdit změnu").dblclick();
      await expect(button("Potvrdit změnu")).toHaveCount(0);
      expect(requests.length).toBe(2);
      expect(requests[0]?.command_id).toBeTruthy();
      expect(requests[1]).toEqual(requests[0]);
      expect(responses[1]).toEqual(responses[0]);
      expect(responses[0]?.changes.length).toBe(1);
      await current(free);
      console.log("replay OK");
      // A separate preview has the same target but a different command ID.
      const [stale] = await Promise.all([
        second.waitForResponse("**/api/v1/timetable/lesson-changes/batch-command"),
        competing.button("Potvrdit změnu").click(),
      ]);
      expect(stale.request().postDataJSON().command_id).not.toBe(requests[0]?.command_id);
      expect(stale.status()).toBe(409);
      await expect(
        second.getByRole("alert").filter({ hasText: "Rozvrh se mezitím změnil" }),
      ).toBeVisible();
      await current(free);
      console.log("stale preview rejected");
    } finally {
      const previousRequests = requests.length;
      await go();
      await change(lesson.room_code ?? "");
      await button("Potvrdit změnu").click();
      await expect(button("Potvrdit změnu")).toHaveCount(0);
      expect(requests.length).toBe(previousRequests + 1);
      await current(lesson);
      console.log("correction OK");
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
