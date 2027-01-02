import type { ChangeLessonsOptions } from "@modules/timetable/substitution/lessons/hooks/useChangeLessons";
import type { LessonSelection } from "@modules/timetable/substitution/lessons/model";

import { apiClient } from "@core/api/client";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/timetable/i18n";
import { ChangeLessons } from "@modules/timetable/substitution/lessons/components/ChangeLessons";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";
import { mustExist } from "../../must-exist";
import { render } from "../../render";
import { second as period, regular as sample } from "./schedule-fixture";

vi.mock("@modules/timetable/workspace/api", () => ({
  workspaceApi: {
    schoolYears: async () => [{ id: "y", starts_on: "2026-09-01", ends_on: "2027-09-01" }],
    resources: async () => ({
      teachers: [{ id: teacher, name: "Nový učitel", is_active: true }],
      rooms: [
        { id: "closed", code: "A", is_active: false },
        { id: room, code: "B", is_active: true },
      ],
    }),
  },
}));

const baseUrl = apiClient.getConfig().baseUrl;
const occurrence = "00000000-0000-4000-8000-000000000001";
const teacher = "00000000-0000-4000-8000-000000000002";
const room = "00000000-0000-4000-8000-000000000003";
const slot = "00000000-0000-4000-8000-000000000004";
const regular = { ...sample, lesson_occurrence_id: occurrence };
const second = { ...period, id: slot };
const plain = { ...regular, change_type: null };
const prior = {
  lesson_occurrence_id: occurrence,
  note: "Změna",
  replacement_teacher_id: teacher,
  room_changed: true,
  replacement_room_id: room,
  replacement_date: "2026-10-26",
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

function editor(selection: LessonSelection, records = [prior]) {
  const setDraft = vi.fn();
  const materialize = vi.fn(async () => selection.lessons.map((row) => row.lesson_occurrence_id));
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("lesson-changes")) return Response.json(records);
    if (path.endsWith("schedule-bell-schedule"))
      return Response.json([{ timetable_version_id: "v", time_slots: [second] }]);
    return new Response(null, { status: 404 });
  });
  const model = { setDraft, materialize } as unknown as ChangeLessonsOptions["model"];
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ConfirmProvider>
          <ChangeLessons {...selection} model={model} onClose={vi.fn()} />
        </ConfirmProvider>
      </RecordCatalogProvider>
    </QueryClientProvider>,
  );
  const submit = screen.getByRole("button", { name: "Zkontrolovat změnu" });
  async function preview() {
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await waitFor(() => expect(setDraft).toHaveBeenCalledTimes(1));
    return mustExist(setDraft.mock.calls[0])[0];
  }
  return { submit, preview, materialize, setDraft };
}

it("preserves previous substitutions and notes when moving a lesson to another period", async () => {
  const draft = await editor({ lessons: [regular], initial: { slot } }).preview();
  expect(draft.changes).toMatchObject([{ ...prior, replacement_time_slot_id: slot }]);
  expect(draft.targetPeriod.id).toBe(slot);
  expect(draft.originalNotes).toEqual({ [occurrence]: "Změna" });
  expect(draft.names.rooms).toEqual({ [room]: "B" });
});

it("removes a room explicitly while keeping the replacement teacher", async () => {
  const draft = await editor({
    lessons: [regular],
    initial: { room: "none", note: "  Venku  " },
  }).preview();
  expect(draft.changes).toMatchObject([{ ...prior, replacement_room_id: null, note: "Venku" }]);
});

it("clears only unavailable selections and retains the valid replacement", async () => {
  const { preview, submit } = editor({
    lessons: [plain],
    initial: { room: "closed", teacher, slot: "gone" },
  });
  const clear = await screen.findByRole("button", { name: "Odebrat nedostupné volby" });
  expect(submit).toBeDisabled();
  fireEvent.click(clear);
  expect((await preview()).values).toMatchObject({ teacher, room: "", slot: "" });
});

it("cancels a mixed-version batch in order without assigning a shared bell", async () => {
  const other = {
    ...plain,
    timetable_version_id: "v2",
    timetable_entry_id: "other",
    lesson_occurrence_id: "00000000-0000-4000-8000-000000000005",
  };
  const { preview, submit } = editor({ lessons: [plain, other] });
  expect(screen.getByText(/Pro změnu času/)).toBeVisible();
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole("radio", { name: "Zrušit vybrané hodiny" }));
  const draft = await preview();
  expect(draft.changes).toMatchObject(
    [occurrence, "00000000-0000-4000-8000-000000000005"].map((lesson_occurrence_id) => ({
      lesson_occurrence_id,
      change_type: "cancelled",
      room_changed: false,
    })),
  );
  expect(draft.targetPeriod).toBeUndefined();
});

it.each([
  { teacher_id: "previous" },
  { room_id: "previous" },
  { starts_at: "2026-10-23T09:00:00+02:00" },
])("invalidates conflict confirmation on further edits after %o changed", async (before) => {
  const { preview, submit } = editor({
    lessons: [plain],
    initial: { kind: "cancelled" },
    original: [{ ...plain, ...before }],
  });
  const check = screen.getByRole("checkbox");
  expect(submit).toBeDisabled();
  fireEvent.click(check);
  expect(submit).toBeEnabled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Výlet" } });
  expect(check).not.toBeChecked();
  expect(submit).toBeDisabled();
  fireEvent.click(check);
  expect((await preview()).changes[0].note).toBe("Výlet");
});

it("does not replace a vanished change with a new one", async () => {
  const { submit, setDraft, materialize } = editor(
    { lessons: [regular], initial: { room: "none" } },
    [],
  );
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  await screen.findByRole("alert");
  expect(materialize).toHaveBeenCalledOnce();
  expect(setDraft).not.toHaveBeenCalled();
});
