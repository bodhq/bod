import type {
  ChangeRequestContext,
  ChangeRequestRead,
  RequestLessonView,
  ScheduleLesson,
} from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { TeacherRequests } from "@modules/timetable/substitution/requests/views/TeacherRequests";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";
import { first, regular, second } from "./schedule-fixture";

const original = apiClient.getConfig().baseUrl;
const lesson = { ...regular, lesson_occurrence_id: "occurrence" } satisfies RequestLessonView;
const request: ChangeRequestRead = {
  id: "proposal",
  status: "proposed",
  reason: "Školení",
  created_by: "account",
  created_at: lesson.starts_at,
  decision_by: null,
  decision_note: null,
  decided_at: null,
  revision: "original",
  original_lessons: [lesson],
  changes: [{ lesson_occurrence_id: lesson.lesson_occurrence_id, change_type: "cancelled" }],
};
const context: ChangeRequestContext = {
  request,
  before: [lesson],
  after: [{ ...lesson, change_type: "cancelled" }],
  current_revision: "latest",
  allowed_decisions: ["withdraw"],
  stale: false,
};
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
});

function open(
  options: {
    focus?: boolean;
    materialize?: boolean;
    secondPage?: boolean;
    lost?: boolean;
    changed?: Record<string, unknown>;
    history?: ChangeRequestContext;
  } = {},
) {
  const calls: string[] = [];
  const writes: Request[] = [];
  const selected: ScheduleLesson = options.materialize
    ? { ...lesson, lesson_occurrence_id: null }
    : lesson;
  history.replaceState(
    null,
    "",
    "/app/timetable" + (options.focus ? "?focusLesson=entry:2026-10-23" : ""),
  );
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: {
      id: "account",
      person_id: lesson.teacher_id,
      active_role: "teacher",
      permissions: ["timetable.read"],
    } as User,
  });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    const path = url.pathname.replace("/api/v1/timetable/", "");
    calls.push(path);
    if (req.method !== "GET") {
      writes.push(req.clone());
      if (path === "materialize")
        return Response.json({
          id: lesson.lesson_occurrence_id,
          timetable_entry_id: lesson.timetable_entry_id,
          scheduled_date: lesson.scheduled_date,
        });
      if (options.lost && writes.length === 1) throw new TypeError("Connection reset");
      return Response.json(request);
    }
    if (path === "schedule")
      return Response.json([
        selected,
        {
          ...lesson,
          teacher_id: "another",
          subject_name: "Cizí výuka",
          timetable_entry_id: "foreign",
        },
        {
          ...lesson,
          change_type: "cancelled",
          subject_name: "Odpadlá výuka",
          timetable_entry_id: "cancelled",
        },
      ]);
    if (path === "schedule-bell-schedule")
      return Response.json([
        { timetable_version_id: lesson.timetable_version_id, time_slots: [first, second] },
      ]);
    if (path === "change-requests") return Response.json(options.history ? [request] : []);
    if (path === "change-requests/proposal/context") return Response.json(options.history);
    if (path === "my-teaching-context") {
      const offset = Number(url.searchParams.get("offset"));
      const item = {
        ...lesson,
        is_retired: false,
        assignment_status: "current",
        ...options.changed,
      };
      return Response.json({
        revision: "latest",
        offset,
        total: options.secondPage ? 2 : 1,
        lessons: [
          options.secondPage && offset === 0
            ? { ...item, lesson_occurrence_id: "different" }
            : item,
        ],
      });
    }
    return new Response(null, { status: 404 });
  });
  const dirty = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ConfirmProvider>
        <TeacherRequests
          period={{ from: lesson.scheduled_date, to: lesson.scheduled_date }}
          onPeriodChange={vi.fn()}
          onDirtyChange={dirty}
        />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return { calls, writes, dirty };
}

async function cancellation() {
  const form = within(await screen.findByRole("dialog"));
  fireEvent.click(form.getByRole("radio", { name: "Zrušit hodinu" }));
  const submit = form.getByRole("button", { name: "Požádat o zrušení hodiny" });
  expect(submit).toBeDisabled();
  fireEvent.change(form.getByRole("textbox", { name: "Důvod změny" }), {
    target: { value: "  Školení " },
  });
  fireEvent.click(submit);
  return submit;
}

it("filters to the teacher's active lessons and restores search results", async () => {
  open();
  const search = await screen.findByRole("searchbox");
  expect(document.body).toHaveTextContent(lesson.subject_name);
  expect(document.body).not.toHaveTextContent(/Cizí výuka|Odpadlá výuka/);
  fireEvent.change(search, { target: { value: "neexistuje" } });
  expect(await screen.findByText("Žádná hodina neodpovídá hledání")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Vymazat hledání" }));
  expect(search).toHaveValue("");
});

it("materializes an occurrence and submits only the cancellation for the matching page", async () => {
  const flow = open({ focus: true, materialize: true, secondPage: true });
  await cancellation();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(flow.calls.filter((path) => path === "my-teaching-context")).toHaveLength(2);
  expect(flow.writes.map((row) => new URL(row.url).pathname)).toEqual([
    "/api/v1/timetable/materialize",
    "/api/v1/timetable/change-requests",
  ]);
  expect(await mustExist(flow.writes[0]).json()).toEqual({
    timetable_entry_id: "entry",
    scheduled_date: lesson.scheduled_date,
  });
  expect(await mustExist(flow.writes[1]).json()).toEqual({
    changes: request.changes,
    reason: request.reason,
    command_id: expect.any(String),
    expected_revision: "latest",
  });
});

it.each([
  { is_retired: true },
  { teacher_id: "different" },
  { room_id: "changed" },
  { scheduled_date: "2026-10-22" },
  { timetable_version_id: "other" },
  { change_type: "cancelled" },
])("rejects a stale lesson %j before writing", async (changed) => {
  const flow = open({ focus: true, changed });
  const submit = await cancellation();
  await screen.findByRole("alert");
  expect(submit).toBeDisabled();
  expect(flow.writes).toEqual([]);
});

it("reuses the exact request after losing a response", async () => {
  const flow = open({ focus: true, lost: true });
  await cancellation();
  const retry = await screen.findByRole("button", { name: "Zopakovat stejné odeslání" });
  expect(screen.getByRole("textbox", { name: "Důvod změny" })).toBeDisabled();
  fireEvent.click(retry);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(flow.writes).toHaveLength(2);
  expect(await mustExist(flow.writes[1]).json()).toEqual(await mustExist(flow.writes[0]).json());
});

it("moves to the selected bell without overwriting an active substitution", async () => {
  const flow = open({ focus: true });
  const form = within(await screen.findByRole("dialog"));
  fireEvent.change(form.getByRole("textbox", { name: "Důvod změny" }), {
    target: { value: request.reason },
  });
  const submit = form.getByRole("button", { name: "Odeslat ke schválení" });
  expect(submit).toBeDisabled();
  fireEvent.click(await form.findByRole("radio", { name: /9:00/ }));
  fireEvent.click(submit);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect((await mustExist(flow.writes[0]).json()).changes).toEqual([
    {
      lesson_occurrence_id: lesson.lesson_occurrence_id,
      change_type: "modified",
      replacement_date: lesson.scheduled_date,
      replacement_time_slot_id: second.id,
    },
  ]);
});

it.each([true, false])("rechecks the right to withdraw before deciding (%s)", async (allowed) => {
  const flow = open({ history: { ...context, allowed_decisions: allowed ? ["withdraw"] : [] } });
  const name = "Stáhnout požadavek";
  fireEvent.click(await screen.findByRole("button", { name }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(flow.calls).toContain("change-requests/proposal/context");
  expect(flow.writes).toHaveLength(allowed ? 1 : 0);
  if (allowed)
    expect(await mustExist(flow.writes[0]).json()).toMatchObject({
      expected_revision: "latest",
      decision: "withdraw",
      note: null,
    });
});
