import type { ClassbookEntriesRead, ScheduleLesson } from "@bod/api-client/types.gen";
import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { patchRow } from "@core/records/api";
import { RecordCatalogProvider } from "@core/records/catalog";
import { OwnAttendance } from "@modules/classbook/attendance/components/OwnAttendance";
import { lessonLimits } from "@modules/classbook/attendance/lesson-selection";
import { ExcuseInbox } from "@modules/classbook/excuses/components/ExcuseInbox";
import { LessonPage } from "@modules/classbook/journal/views/LessonPage";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { getMyAttendance } from "../../../../modules/classbook/web/src/attendance/api";
import { getMyExcuses } from "../../../../modules/classbook/web/src/excuses/api";
import {
  getLessonDetail,
  getMyLessons,
  recordScheduledLesson,
  signLesson,
  updateLesson,
} from "../../../../modules/classbook/web/src/journal/api";
import { getResource, resources, workflows } from "../../fixtures/catalog";
import { chooseOption, openActions, render } from "../../render";

// Exercise different API limits so copying today's values between forms fails.
vi.mock("@bod/api-client/zod.gen", async (importOriginal) => {
  const api = await importOriginal<typeof import("@bod/api-client/zod.gen")>();
  return {
    ...api,
    zMarkAttendance: api.zMarkAttendance.extend({
      note: api.zMarkAttendance.shape.note.unwrap().unwrap().max(37).nullish(),
    }),
    zExcuseRequest: api.zExcuseRequest.extend({
      attendance_record_ids: api.zExcuseRequest.shape.attendance_record_ids.max(3),
    }),
    zAttendanceResolutionBatch: api.zAttendanceResolutionBatch.extend({
      records: api.zAttendanceResolutionBatch.shape.records.max(4),
    }),
    zDecisionBatch: api.zDecisionBatch.extend({
      record_ids: api.zDecisionBatch.shape.record_ids.max(5),
      note: api.zDecisionBatch.shape.note.unwrap().unwrap().max(53).nullish(),
    }),
  };
});

it("keeps request, resolution and review selection limits independent", () => {
  expect(lessonLimits).toEqual({ request: 3, resolution: 4, review: 5 });
});

vi.mock("@core/ui/overlays/ConfirmProvider", () => ({ useConfirm: () => vi.fn() }));
vi.mock("@core/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@core/routing")>()),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/app/classbook",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@core/ui/feedback/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("@core/hooks/useQueryValue", async () => {
  const { useState } = await import("react");
  return { useQueryValue: (_key: string, fallback = "") => useState(fallback) };
});

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <RecordCatalogProvider catalog={{ resources, workflows }}>{children}</RecordCatalogProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl: "" });
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
});

it.each([
  getMyLessons,
  getMyExcuses,
  () => getMyAttendance("student"),
])("keeps personal records beyond the first API page", async (load) => {
  const offsets: number[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      const url = new URL(input.url);
      const offset = Number(url.searchParams.get("offset"));
      offsets.push(offset);
      return Response.json(
        Array.from({ length: offset === 0 ? 50 : 2 }, (_, index) => ({
          id: `record-${offset + index}`,
        })),
      );
    }),
  );
  const rows = await load();
  expect(rows).toHaveLength(52);
  expect(rows.at(-1)?.id).toBe("record-51");
  expect(offsets).toEqual([0, 50]);
});

it("loads a parent's linked child and selects children by name", async () => {
  useAuthStore.setState({
    user: {
      id: "parent",
      active_role: "parent",
      permissions: ["profile.self.read", "classbook.read", "attendance.request"],
    } as User,
  });
  const students: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      const url = new URL(input.url);
      if (url.pathname.endsWith("/my-children"))
        return Response.json([
          { student_id: "anna", name: "Anna Nováková" },
          { student_id: "jan", name: "Jan Novák" },
        ]);
      students.push(url.searchParams.get("student_id") ?? "");
      return Response.json([]);
    }),
  );
  render(<OwnAttendance />, { wrapper });
  const picker = await screen.findByRole("combobox", { name: "Dítě" });
  await waitFor(() => expect(students).toContain("anna"));
  await chooseOption(picker, "Jan Novák");
  await waitFor(() => expect(students).toContain("jan"));
  expect(screen.queryByLabelText(/Identifikátor/)).toBeNull();
});

it.each([
  { markAbsent: true, expected: "absent" },
  { markAbsent: false, expected: "present" },
])("saves an unrecorded student as $expected when saving the lesson", async ({
  markAbsent,
  expected,
}) => {
  useAuthStore.setState({
    user: {
      id: "teacher",
      permissions: ["profile.self.read", "classbook.read", "classbook.write", "attendance.mark"],
    } as User,
  });
  const entry = {
    id: "lesson",
    actual_teacher_id: "teacher",
    subject_id: "math",
    group_id: "group",
    topic: "Rovnice",
    note: null,
    status: "draft",
    updated_at: "2026-11-17T07:00:00Z",
    starts_at: "2026-11-17T07:00:00Z",
    ends_at: "2026-11-17T07:45:00Z",
  } as ClassbookEntriesRead;
  let body: unknown;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      if (input.method === "PUT") {
        const batch = await input.json();
        body = batch;
        return Response.json([{ ...batch.records[0], classbook_entry_id: entry.id }]);
      }
      if (input.method === "PATCH") return Response.json(entry);
      return Response.json({
        lesson: entry,
        participants: [{ student_id: "anna", name: "Anna Nováková", attendance: null }],
      });
    }),
  );
  render(<LessonPage entry={entry} names={{}} onDirtyChange={vi.fn()} />, { wrapper });
  const checkbox = await screen.findByRole("checkbox", { name: "Chybí: Anna Nováková" });
  expect(body).toBeUndefined();
  fireEvent.change(screen.getByLabelText("Probraná látka"), { target: { value: "Zlomky" } });
  const hint = /Zkontrolujte předvyplněnou přítomnost/;
  expect(screen.getByText(hint)).toBeVisible();
  if (markAbsent) {
    fireEvent.click(checkbox);
    expect(screen.queryByText(hint)).toBeNull();
  }
  expect(screen.queryByLabelText("Interní poznámka: Anna Nováková")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Uložit zápis" }));
  await waitFor(() => expect(body).toBeDefined());
  expect(body).toEqual({
    records: [
      {
        student_id: "anna",
        status: expected,
        late_minutes: null,
        missed_minutes: null,
        note: null,
      },
    ],
  });
});

it.each([
  "ok",
  "retry",
  "switch after lesson",
  "switch after attendance",
  "wrong lesson",
  "attendance missing",
  "attendance wrong lesson",
  "attendance wrong student",
])("keeps the lesson, attendance and signature in one session (%s)", async (scenario) => {
  const failFirst = scenario === "retry";
  const switchSession = () => useAuthStore.getState().setSessionUser(useAuthStore.getState().user);
  useAuthStore.setState({
    user: {
      id: "teacher",
      permissions: ["profile.self.read", "classbook.read", "classbook.write", "attendance.mark"],
    } as User,
  });
  let entry = {
    id: "lesson",
    actual_teacher_id: "teacher",
    subject_id: "math",
    group_id: "group",
    topic: "Rovnice",
    note: null,
    status: "draft",
    updated_at: "2026-11-17T07:00:00Z",
    starts_at: "2026-11-17T07:00:00Z",
    ends_at: "2026-11-17T07:45:00Z",
  } as ClassbookEntriesRead;
  const calls: string[] = [];
  const revisions: string[] = [];
  let fail = failFirst;
  let stored: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      if (input.method === "PATCH") {
        const patch = await input.json();
        revisions.push(patch.expected_updated_at);
        entry = { ...entry, topic: patch.topic, updated_at: "2026-11-17T08:00:00Z" };
        calls.push("lesson");
        if (scenario === "switch after lesson") switchSession();
        if (scenario === "wrong lesson") return Response.json({ ...entry, id: "another" });
        return Response.json(entry);
      }
      if (input.method === "PUT") {
        calls.push("attendance");
        if (fail) {
          fail = false;
          return Response.json(
            { error: { code: "VALIDATION_ERROR", message: "Docházku se nepodařilo uložit." } },
            { status: 422 },
          );
        }
        const { records } = await input.json();
        stored = records;
        if (scenario === "switch after attendance") switchSession();
        if (scenario === "attendance missing") return Response.json([]);
        return Response.json([
          {
            ...records[0],
            classbook_entry_id: scenario === "attendance wrong lesson" ? "another" : entry.id,
            student_id: scenario === "attendance wrong student" ? "other" : records[0].student_id,
          },
        ]);
      }
      if (input.method === "POST") {
        calls.push("sign");
        entry = { ...entry, status: "signed" };
        return Response.json(entry);
      }
      return Response.json({
        lesson: entry,
        participants: [{ student_id: "anna", name: "Anna Nováková", attendance: null }],
      });
    }),
  );
  render(<LessonPage entry={entry} names={{}} onDirtyChange={vi.fn()} />, { wrapper });
  const openDetail = async (name: string) => {
    const menu = openActions(
      await screen.findByRole("button", { name: "Podrobnosti: Anna Nováková" }),
    );
    fireEvent.click(within(menu).getByRole("button", { name, hidden: true }));
  };
  await openDetail("Pozdní příchod");
  fireEvent.change(screen.getByLabelText("Zpoždění: Anna Nováková"), { target: { value: "7" } });
  await openDetail("Poznámka");
  expect(screen.getByLabelText("Interní poznámka: Anna Nováková")).toHaveAttribute(
    "maxlength",
    "37",
  );
  expect(screen.getByLabelText("Probraná látka")).not.toHaveAttribute("maxlength");
  fireEvent.change(screen.getByLabelText("Interní poznámka: Anna Nováková"), {
    target: { value: "Příjezd autobusem" },
  });
  fireEvent.change(screen.getByLabelText("Probraná látka"), {
    target: { value: "Rovnice se závorkami" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Uložit a podepsat" }));
  if (scenario === "wrong lesson") {
    await screen.findByText(/Hodinu se nepodařilo určit/);
    expect(calls).toEqual(["lesson"]);
    return;
  }
  if (scenario.startsWith("attendance ")) {
    await screen.findByText(/Uložení docházky se nepodařilo ověřit/);
    expect(calls).toEqual(["lesson", "attendance"]);
    expect(screen.getByLabelText("Interní poznámka: Anna Nováková")).toHaveValue(
      "Příjezd autobusem",
    );
    return;
  }
  if (scenario.startsWith("switch")) {
    await screen.findByText(/Přihlášení se změnilo/);
    expect(calls).toEqual(
      scenario === "switch after lesson" ? ["lesson"] : ["lesson", "attendance"],
    );
    return;
  }
  if (failFirst) {
    await screen.findByText("Docházku se nepodařilo uložit.");
    expect(calls).toEqual(["lesson", "attendance"]);
    await openDetail("Pozdní příchod");
    expect(screen.getByLabelText("Zpoždění: Anna Nováková")).toHaveValue(7);
    fireEvent.click(screen.getByRole("button", { name: "Uložit a podepsat" }));
  }
  await waitFor(() => expect(calls.at(-1)).toBe("sign"));
  expect(calls).toEqual(
    failFirst
      ? ["lesson", "attendance", "lesson", "attendance", "sign"]
      : ["lesson", "attendance", "sign"],
  );
  expect(stored).toEqual([
    {
      student_id: "anna",
      status: "late",
      late_minutes: 7,
      missed_minutes: null,
      note: "Příjezd autobusem",
    },
  ]);
  expect(entry.topic).toBe("Rovnice se závorkami");
  if (failFirst) expect(revisions[1]).toBe("2026-11-17T08:00:00Z");
});

it.each([
  false,
  true,
])("loads only the opened excuse and decides selected absences in one batch (select all: %s)", async (selectAll) => {
  let detailLoads = 0;
  let body: unknown;
  let decisionPath = "";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      const url = new URL(input.url);
      if (input.method === "POST") {
        decisionPath = url.pathname;
        body = await input.json();
        return Response.json({});
      }
      if (url.pathname.endsWith("/excuse-inbox"))
        return Response.json([
          {
            id: "request",
            student_name: "Anna Nováková",
            status: "open",
            pending_count: 2,
            reason: "Návštěva lékaře",
            created_at: "2026-11-15T08:00:00Z",
          },
        ]);
      detailLoads++;
      return Response.json({
        id: "request",
        student_name: "Anna Nováková",
        created_at: "2026-11-15T08:00:00Z",
        status: "open",
        reason: "Návštěva lékaře",
        items: [
          {
            item: { attendance_record_id: "absence", decision: "pending" },
            attendance: { status: "absent" },
            starts_at: "2026-11-14T08:00:00Z",
            ends_at: "2026-11-14T08:45:00Z",
            subject_name: "Matematika",
            can_decide: true,
          },
          {
            item: { attendance_record_id: "second", decision: "pending" },
            attendance: { status: "absent" },
            starts_at: "2026-11-14T09:00:00Z",
            ends_at: "2026-11-14T09:45:00Z",
            subject_name: "Fyzika",
            can_decide: true,
          },
        ],
      });
    }),
  );
  render(<ExcuseInbox />, { wrapper });
  const openName = "Vyřídit žádost Anna Nováková";
  await screen.findByRole("button", { name: openName });
  expect(detailLoads).toBe(0);
  fireEvent.change(screen.getByLabelText("Hledat omluvenku"), {
    target: { value: "Nenalezený žák" },
  });
  expect(screen.getByText("Žádná omluvenka neodpovídá hledání")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Zrušit hledání" }));
  fireEvent.click(await screen.findByRole("button", { name: openName }));
  await screen.findByRole("checkbox", { name: /^Vybrat Matematika/ });
  expect(screen.getByLabelText("Poznámka (nepovinná)")).toHaveAttribute("maxlength", "53");
  fireEvent.change(screen.getByLabelText("Poznámka (nepovinná)"), {
    target: { value: "Potvrzeno rodičem" },
  });
  fireEvent.click(screen.getByRole("checkbox", { name: /^Vybrat Fyzika/ }));
  if (selectAll) fireEvent.click(screen.getByRole("checkbox", { name: "Vybrat celý den" }));
  const action = selectAll ? "Omluvit absenci" : "Omluvit vybrané hodiny";
  fireEvent.click(screen.getByRole("button", { name: action }));
  await waitFor(() =>
    expect(body).toEqual({
      command_id: expect.any(String),
      record_ids: selectAll ? ["absence", "second"] : ["absence"],
      decision: "approved",
      note: "Potvrzeno rodičem",
    }),
  );
  expect(decisionPath).toBe("/api/v1/classbook/excuse-requests/request/decide");
});

it("sends the loaded journal revision and correction reason when correcting a signed entry", async () => {
  let body: unknown;
  let path = "";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      body = await input.json();
      path = new URL(input.url).pathname;
      return Response.json({ id: "lesson" });
    }),
  );
  const entry = {
    id: "lesson",
    updated_at: "2026-11-15T08:00:00Z",
    status: "signed",
  } as ClassbookEntriesRead;
  await updateLesson(
    entry,
    { topic: "Opravená látka", correction_reason: "Doplnění po kontrole" },
    true,
  );
  expect(path).toBe("/api/v1/classbook/classbook-entries/lesson");
  expect(body).toMatchObject({
    expected_updated_at: entry.updated_at,
    correction_reason: "Doplnění po kontrole",
    topic: "Opravená látka",
  });
});

it("keeps the original timetable state when moving a loaded entry", async () => {
  let body: unknown;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      body = await input.json();
      return Response.json({});
    }),
  );
  const id = "b2dd5555-9997-4a7e-b25e-99200adb6db3";
  const previous = {
    id,
    timetable_version_id: id,
    teaching_assignment_id: id,
    cycle_week_id: id,
    day_of_week: 1,
    time_slot_id: id,
    room_id: null,
    is_locked: false,
  };
  await patchRow(getResource("timetable_entries"), previous, { day_of_week: 2 });
  expect(body).toMatchObject({ day_of_week: 2, expected_state: previous });
});

it("does not create a classbook entry when the timetable confirms a different date", async () => {
  const fetch = vi.fn(async () =>
    Response.json({
      id: "another-day",
      timetable_entry_id: "entry",
      scheduled_date: "2026-09-02",
    }),
  );
  vi.stubGlobal("fetch", fetch);
  const lesson = { timetable_entry_id: "entry", scheduled_date: "2026-09-01" } as ScheduleLesson;
  await expect(recordScheduledLesson(lesson, "Rovnice", "")).rejects.toThrow();
  expect(fetch).toHaveBeenCalledOnce();
});

it("rejects details and signature receipts for another lesson", async () => {
  const foreign = { id: "another", status: "signed" };
  vi.stubGlobal("fetch", async (req: Request) =>
    Response.json(req.method === "GET" ? { lesson: foreign, participants: [] } : foreign),
  );
  await expect(getLessonDetail("lesson")).rejects.toThrow(/Hodinu se nepodařilo určit/);
  await expect(signLesson("lesson")).rejects.toThrow(/Hodinu se nepodařilo určit/);
});

it.each([
  "ok",
  "logout",
  "wrong occurrence",
  "wrong receipt",
])("verifies the scheduled lesson and its timezone (%s)", async (mode) => {
  const id = "b2dd5555-9997-4a7e-b25e-99200adb6db3";
  const bodies: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      bodies.push(await input.json());
      if (input.url.endsWith("/materialize")) {
        if (mode === "logout") useAuthStore.getState().setSessionUser(null);
        return Response.json({ id, timetable_entry_id: id, scheduled_date: "2026-09-01" });
      }
      return Response.json({
        id: "record",
        lesson_occurrence_id: mode === "wrong receipt" ? "another" : id,
      });
    }),
  );
  const lesson = {
    timetable_entry_id: id,
    lesson_occurrence_id: mode === "wrong occurrence" ? "another" : null,
    scheduled_date: "2026-09-01",
    group_id: id,
    subject_id: id,
    teacher_id: id,
    room_id: null,
    starts_at: "2026-09-01T08:00:00+02:00",
    ends_at: "2026-09-01T08:45:00+02:00",
  } as ScheduleLesson;
  if (mode.startsWith("wrong")) {
    await expect(recordScheduledLesson(lesson, "Rovnice", "")).rejects.toThrow(
      /Hodinu se nepodařilo určit/,
    );
    expect(bodies).toHaveLength(mode === "wrong occurrence" ? 1 : 2);
    return;
  }
  if (mode === "logout") {
    await expect(recordScheduledLesson(lesson, "Rovnice", "")).rejects.toThrow(
      /Přihlášení se změnilo/,
    );
    expect(bodies).toHaveLength(1);
    return;
  }
  await recordScheduledLesson(lesson, "Rovnice", "");
  expect(bodies).toHaveLength(2);
  expect(bodies[0]).toEqual({ timetable_entry_id: id, scheduled_date: lesson.scheduled_date });
  expect(bodies[1]).toMatchObject({
    starts_at: lesson.starts_at,
    ends_at: lesson.ends_at,
    lesson_occurrence_id: id,
    topic: "Rovnice",
  });
  await patchRow(
    getResource("classbook_entries"),
    { id, updated_at: lesson.starts_at },
    { topic: "Doplnění" },
  );
  expect(bodies[2]).toMatchObject({ expected_updated_at: lesson.starts_at });
});
