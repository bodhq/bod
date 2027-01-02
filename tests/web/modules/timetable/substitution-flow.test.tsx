import type { ScheduleLesson } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/timetable/i18n";
import {
  useSubstitution,
  useSubstitutionRoute,
} from "@modules/timetable/substitution/hooks/useSubstitution";
import { act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { anchor, lesson } from "../../../../modules/timetable/web/tests/lesson";
import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const extra: ScheduleLesson = {
  ...lesson,
  lesson_occurrence_id: null,
  change_type: null,
  timetable_entry_id: "extra",
};
const draft = {
  original: [lesson],
  names: {},
  values: { room: "new" },
  originalNotes: { lesson: "Poznámka" },
  changes: [
    { lesson_occurrence_id: "lesson", change_type: "cancelled" as const, room_changed: false },
  ],
};

async function open() {
  history.replaceState(null, "", "/app/timetable?changesTab=lessons&changesFrom=" + anchor);
  useAuthStore.getState().setSessionUser({
    id: "staff",
    permissions: ["timetable.read", "timetable.substitute"],
  } as User);
  const state = {
    schedule: [lesson, extra] as ScheduleLesson[],
    receipt: { timetable_entry_id: "extra", scheduled_date: anchor, id: "generated" },
  };
  const writes: Request[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (req: Request) => {
      const path = new URL(req.url).pathname;
      if (path.endsWith("/schedule")) return Response.json(state.schedule);
      writes.push(req.clone());
      return Response.json(path.endsWith("/materialize") ? state.receipt : {});
    }),
  );
  let model!: ReturnType<typeof useSubstitution>;
  function Workspace() {
    model = useSubstitution(useSubstitutionRoute());
    return null;
  }
  mountWorkspace(<Workspace />);
  await waitFor(() => expect(model.hydrated).toHaveLength(2));
  return { current: () => model, writes, state };
}

it("resolves a new occurrence once, recommends the requested resource and clears stale suggestions", async () => {
  const { current, writes } = await open();
  act(() => current().recommend(extra, "room"));
  await waitFor(() => expect(current().recommendations.isSuccess).toBe(true));
  expect(await mustExist(writes[0]).json()).toEqual({
    timetable_entry_id: "extra",
    scheduled_date: anchor,
  });
  expect(await mustExist(writes[1]).json()).toEqual({
    lesson_occurrence_id: "generated",
    replace: "room",
  });
  expect(current().hydrated[1]?.lesson_occurrence_id).toBe("generated");
  act(() => current().setSelected(() => ["extra"]));
  expect(current().recommendations.isIdle).toBe(true);
  act(() => current().recommend(extra, "teacher"));
  await waitFor(() => expect(writes).toHaveLength(3));
  expect(await mustExist(writes[2]).json()).toEqual({
    lesson_occurrence_id: "generated",
    replace: "teacher",
  });
  act(() => current().setPeriod({ from: "2026-09-08", to: "2026-09-09" }));
  expect(current().selected).toEqual([]);
  expect(current().recommendations.isIdle).toBe(true);
});

it.each([
  { timetable_entry_id: "other" },
  { scheduled_date: "2026-09-09" },
  { id: "" },
])("does not request substitutes for an inconsistent occurrence receipt %j", async (change) => {
  const { current, writes, state } = await open();
  Object.assign(state.receipt, change);
  act(() => current().recommend(extra, "room"));
  await waitFor(() =>
    expect(current().recommendations.isError || current().recommendations.isSuccess).toBe(true),
  );
  expect(writes).toHaveLength(1);
  expect(current().recommendations.isError).toBe(true);
  expect(current().hydrated[1]?.lesson_occurrence_id).toBeNull();
});

it("reloads the latest substitution but retains manual choices and original notes", async () => {
  const { current, state } = await open();
  act(() => current().setDraft(draft));
  state.schedule = [{ ...lesson, room_id: "updated" }, extra];
  await act(async () => current().reviseDraft([extra]));
  expect(current().editing).toMatchObject({
    lessons: state.schedule,
    original: [lesson, extra],
    initial: draft.values,
    originalNotes: draft.originalNotes,
  });
  expect(current().draft).toBeNull();
});

const conflicts: ScheduleLesson[][] = [
  [{ ...lesson, change_type: "cancelled" }, extra],
  [{ ...lesson, timetable_entry_id: "other" }, extra],
  [lesson, { ...extra, room_id: "moved" }],
  [lesson, { ...extra, lesson_occurrence_id: lesson.lesson_occurrence_id }],
  [extra],
];
it.each(
  conflicts.map((schedule) => ({ schedule })),
)("keeps the draft closed for editing after a conflicting refresh %#", async ({ schedule }) => {
  const { current, state, writes } = await open();
  act(() => current().setDraft(draft));
  state.schedule = schedule;
  await expect(current().reviseDraft([extra])).rejects.toThrow();
  expect(current().draft).toEqual(draft);
  expect(current().editing).toBeNull();
  expect(writes).toHaveLength(0);
});

it("stops a pending recommendation if the session changes before the receipt", async () => {
  const { current, writes } = await open();
  const reply = Promise.withResolvers<Response>();
  const fetch = vi.mocked(globalThis.fetch);
  fetch.mockImplementationOnce(async (input) => {
    writes.push(input as Request);
    return reply.promise;
  });
  act(() => current().recommend(extra, "teacher"));
  await waitFor(() => expect(writes).toHaveLength(1));
  act(() => useAuthStore.getState().setSessionUser(null));
  reply.resolve(Response.json({ id: "late", timetable_entry_id: "extra", scheduled_date: anchor }));
  await waitFor(() => expect(current().recommendations.isError).toBe(true));
  expect(writes).toHaveLength(1);
  expect(current().hydrated[1]?.lesson_occurrence_id).toBeNull();
});

it("sends a proposal decision for the reviewed request and revision", async () => {
  const { current, writes } = await open();
  await act(async () => {
    await current().decide.mutateAsync({
      id: "proposal",
      revision: "r1",
      decision: "reject",
      note: "",
    });
  });
  expect(writes).toHaveLength(1);
  expect(mustExist(writes[0]).url).toMatch(/change-requests\/proposal\/decide$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    decision: "reject",
    note: null,
    expected_revision: "r1",
    command_id: expect.any(String),
  });
});
