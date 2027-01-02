import type {
  CalendarEventTeachingImpact,
  EventRead,
  TeachingImpactDecision,
} from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { EventTeachingImpact } from "@modules/timetable/substitution/calendar/components/EventTeachingImpact";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const event_id = crypto.randomUUID();
const occurrence_id = crypto.randomUUID();
const starts_at = "2099-05-04T08:00:00Z";
const ends_at = "2099-05-04T10:00:00Z";
const created_at = "2026-10-01T10:00:00Z";
const event: EventRead = {
  id: event_id,
  occurrence_id,
  title: "Exkurze",
  starts_at,
  ends_at,
  all_day: false,
  status: "active",
  description: null,
  target_group_ids: ["g"],
  created_at,
  updated_at: created_at,
  organizer_id: "teacher",
  location: null,
  revision: "v1",
  timezone: "Europe/Prague",
};
const lesson = { timetable_entry_id: crypto.randomUUID(), scheduled_date: "2099-05-04" };
const extra = crypto.randomUUID();
const common = {
  starts_at,
  ends_at,
  group_name: "1.A",
  group_id: "g",
  student_ids: ["p"],
  subject_id: "s",
  subject_name: "Čeština",
  teacher_id: "t",
  teacher_name: "Jana Malá",
  room_id: "r",
  room_name: "Knihovna",
  directly_targeted_group: true,
};
const impact_revision = "a".repeat(64);
const selection_revision = "b".repeat(64);
const preview: CalendarEventTeachingImpact = {
  event_id,
  occurrence_id,
  starts_at,
  ends_at,
  event_title: event.title,
  event_status: event.status,
  impact_revision,
  eligibility_available: true,
  attendance_included: true,
  reservations_included: false,
  target_scope: "occurrence",
  timetable_coverage: "complete",
  offset: 0,
  limit: 50,
  total: 1,
  extra_total: 1,
  lessons: [{ ...common, ...lesson, lesson_occurrence_id: null }],
  extra_lessons: [{ ...common, extra_lesson_id: extra }],
};
const decision: TeachingImpactDecision = {
  id: crypto.randomUUID(),
  event_id,
  occurrence_id,
  impact_revision,
  reason: "Výlet",
  created_at,
  created_by: "teacher",
  status: "applied",
  reverted_at: null,
  reverted_by: null,
  changes: [{ kind: "lesson", record_id: "occurrence" }],
};
const rights = ["timetable.substitute", "timetable.extra.review"];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
  useAuthStore.setState({ user: null });
});

function setup(data: Partial<CalendarEventTeachingImpact> = {}, permissions = rights) {
  const calls: unknown[] = [];
  const checked: Partial<CalendarEventTeachingImpact> = {};
  const applied = { ...decision };
  const page = { ...preview, ...data };
  const history: TeachingImpactDecision[] = [];
  const reverted: Partial<TeachingImpactDecision> = {};
  const dirty = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useAuthStore.setState({ user: { id: "teacher", permissions } as User });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    const root = "/api/v1/timetable/calendar-events/" + event_id + "/teaching-impact";
    if (url.pathname === root && url.searchParams.get("occurrence_id") === occurrence_id)
      return Response.json(page);
    if (url.pathname === root + "/decisions") return Response.json(history);
    if (req.method !== "POST") return new Response(null, { status: 404 });
    const body = await req.json();
    calls.push(body);
    if (url.pathname === root + "/preview")
      return Response.json({
        ...page,
        selection_checked: true,
        confirmation_available: true,
        selection_revision,
        selected_lessons: body.lessons,
        selected_extra_lesson_ids: body.extra_lesson_ids,
        ...checked,
      });
    if (url.pathname === root + "/apply") {
      history.push(applied);
      return Response.json(applied);
    }
    if (url.pathname === root + "/" + decision.id + "/revert") {
      history[0] = { ...applied, status: "reverted", reverted_at: created_at, ...reverted };
      return Response.json(history[0]);
    }
    return new Response(null, { status: 404 });
  });
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <EventTeachingImpact event={event} onDirtyChange={dirty} />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return { calls, page, checked, applied, dirty, client, reverted, history };
}

const select = () => screen.findByLabelText(/Vybrat tento termín/);
const button = (name: string) => screen.getByRole("button", { name });
const cancel = () => button("Zrušit vybrané hodiny");

async function review(mixed = false) {
  fireEvent.click(await select());
  if (mixed) {
    fireEvent.click(screen.getByText("Mimořádná výuka (1)"));
    fireEvent.click(screen.getByLabelText(/Vybrat mimořádnou výuku/));
  }
  fireEvent.click(button("Zkontrolovat vybranou změnu"));
  expect(cancel()).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: " Výlet " } });
  fireEvent.click(button("Ověřit vybrané hodiny"));
}

it("checks a mixed selection, applies it to one occurrence and restores it from history", async () => {
  const { calls, applied, dirty } = setup();
  applied.changes = [...decision.changes, { kind: "extra_lesson", record_id: extra }];
  await review(true);
  await screen.findByText(/Hodiny lze zrušit/);
  fireEvent.click(cancel());
  await screen.findByText(/Změna byla provedena.*2/);
  expect(dirty).toHaveBeenLastCalledWith(false);
  const selection = {
    occurrence_id,
    reason: "Výlet",
    expected_impact_revision: impact_revision,
    lessons: [lesson],
    extra_lesson_ids: [extra],
  };
  expect(calls).toEqual([
    selection,
    {
      ...selection,
      expected_selection_revision: selection_revision,
      command_id: expect.any(String),
    },
  ]);
  fireEvent.click(await screen.findByRole("button", { name: "Vrátit změny výuky" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Změna plánu" } });
  fireEvent.click(dialog.getByRole("button", { name: "Uložit" }));
  await screen.findByText("Změny byly vrácené");
  expect(calls[2]).toMatchObject({ reason: "Změna plánu" });
});

it("blocks an already checked dialog when the underlying timetable changes", async () => {
  const { page, client, calls } = setup();
  await review();
  await screen.findByText(/Hodiny lze zrušit/);
  page.impact_revision = "c".repeat(64);
  await act(async () => {
    await client.refetchQueries({ type: "active" });
  });
  await waitFor(() => expect(cancel()).toBeDisabled());
  expect(calls).toHaveLength(1);
});

it("keeps the reversal dialog open for a receipt from another decision", async () => {
  const { history, reverted } = setup();
  history.push(decision);
  reverted.id = "other";
  fireEvent.click(await screen.findByRole("button", { name: "Vrátit změny výuky" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Oprava" } });
  fireEvent.click(dialog.getByRole("button", { name: "Uložit" }));
  await waitFor(() => expect(dialog.queryAllByRole("alert").length).toBeGreaterThan(0));
  expect(screen.getByRole("dialog")).toBeVisible();
});

it("requires a fresh check when the reason changes", async () => {
  setup();
  await review();
  await screen.findByText(/Hodiny lze zrušit/);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Oprava" } });
  expect(cancel()).toBeDisabled();
});

it("invalidates selection after refreshing a changed timetable", async () => {
  const { page, client, dirty } = setup();
  fireEvent.click(await select());
  page.impact_revision = "c".repeat(64);
  await act(async () => {
    await client.refetchQueries({ type: "active" });
  });
  await screen.findByRole("alert");
  expect(button("Zkontrolovat vybranou změnu")).toBeDisabled();
  fireEvent.click(button("Zrušit výběr"));
  expect(dirty).toHaveBeenLastCalledWith(false);
});

it("shows a read-only impact for a planner without substitution rights", async () => {
  setup({}, ["timetable.edit"]);
  await screen.findByText(/Ke zrušení hodin potřebujete/);
  expect(screen.queryByRole("checkbox")).toBeNull();
});

it("respects extra lesson permission and indirect group restrictions", async () => {
  setup({ lessons: [{ ...mustExist(preview.lessons[0]), directly_targeted_group: false }] }, [
    "timetable.substitute",
  ]);
  expect(await select()).toBeDisabled();
  fireEvent.click(screen.getByText("Mimořádná výuka (1)"));
  expect(screen.getByLabelText(/Vybrat mimořádnou výuku/)).toBeDisabled();
});

it.each([
  { event_id: "other" },
  { occurrence_id: "other" },
  { event_status: "cancelled" },
])("disables selection on an unrelated or inactive event %j", async (data) => {
  setup(data);
  expect(await select()).toBeDisabled();
});

it.each([
  { selected_lessons: [] },
  { selected_extra_lesson_ids: [extra] },
  { event_id: "other" },
  { selection_revision: "bad" },
  { impact_revision: "other" },
])("rejects a mismatched selection check %j", async (change) => {
  const { checked } = setup();
  Object.assign(checked, change);
  await review();
  await waitFor(() =>
    expect(screen.queryByText(/Výběr už neodpovídá|Hodiny lze zrušit/)).toBeTruthy(),
  );
  expect(cancel()).toBeDisabled();
});

it("does not display a success receipt for a different occurrence", async () => {
  const { applied } = setup();
  applied.occurrence_id = "other";
  await review();
  await screen.findByText(/Hodiny lze zrušit/);
  fireEvent.click(cancel());
  await waitFor(() => expect(screen.queryAllByRole("alert").length).toBeGreaterThan(0));
  expect(screen.queryByText(/Změna byla provedena/)).toBeNull();
});
