import type {
  GenerationPreview,
  GenerationResult,
  TimetableIssue,
} from "@bod/api-client/types.gen";

import "@modules/timetable/i18n";
import { generationApi } from "@modules/timetable/planning/generation/api";
import { useGenerationPreview } from "@modules/timetable/planning/generation/hooks/useGenerationPreview";
import {
  comparisonIssue,
  generationChanges,
  generationImpact,
  generationReviewState,
  transferPairs,
} from "@modules/timetable/planning/generation/review";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@modules/timetable/planning/generation/api", () => ({
  generationApi: { preview: vi.fn() },
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const first = {
  id: "a",
  teaching_assignment_id: "math",
  day_of_week: 1,
  cycle_week_id: "A",
  time_slot_id: "one",
  room_id: "101",
  room_code: "D101",
};
const second = { ...first, id: "b", time_slot_id: "two", room_id: "102", room_code: "D102" };
const moved = { ...first, id: "moved", day_of_week: 6, room_id: "201", room_code: "K201" };

function preview() {
  const common = {
    version: { id: "draft" },
    assignments: [
      {
        teaching_assignment_id: "math",
        teacher_id: "teacher",
        teacher_name: "Marie Nováková",
        group_id: "class",
        group_name: "1.A",
        subject_name: "Matematika",
      },
    ],
    time_slots: [
      { id: "one", start_time: "08:00" },
      { id: "two", start_time: "09:00" },
    ],
    cycle_weeks: [{ id: "A" }, { id: "B" }],
    workloads: [{ remaining_periods: 0 }],
  };
  return {
    before: { ...common, entries: [first, second] },
    after: { ...common, entries: [{ ...moved }, { ...second, id: "new" }] },
    groups: [{ id: "class", name: "1.A", scope_ids: ["class"] }],
    issues: [],
    run_id: "run",
    input_revision: "r",
    current_revision: "r",
    result_revision: "candidate",
  } as unknown as GenerationPreview;
}

it("counts a move once even when the solver rekeys the unchanged placement", () => {
  const data = preview();
  expect(generationChanges(data)).toEqual([{ kind: "changed", before: first, after: moved }]);
  expect(generationImpact(data)).toEqual({
    changed: 1,
    removed: 0,
    added: 0,
    groups: ["1.A"],
    teachers: 1,
  });
  expect(comparisonIssue(data)).toBeNull();
  const [entry] = data.after.entries;
  const [workload] = data.after.workloads;
  if (!entry || !workload) throw new Error("Incomplete preview fixture");
  entry.cycle_week_id = "B";
  expect(generationImpact(data)).toMatchObject({ changed: 0, removed: 1, added: 1 });
  entry.room_id = null;
  expect(comparisonIssue(data)).toBe("generator.incompleteRooms");
  data.before.workloads = [];
  expect(comparisonIssue(data)).toBe("generator.incompleteBaseline");
  workload.remaining_periods = 1;
  expect(comparisonIssue(data)).toBe("generator.incompleteCandidate");
});

it("resolves room transfer direction from time and counts each person only once", () => {
  const data = preview();
  data.after.entries = data.before.entries.map((entry) => ({ ...entry }));
  const finding = { code: "room_transfer", entry_ids: ["b", "a"], student_ids: ["u", "v"] };
  data.issues = [
    finding,
    { ...finding, entry_ids: ["a", "b"], student_ids: ["u"], teacher_id: "t" },
  ] as TimetableIssue[];
  const pairs = transferPairs(data);
  expect(pairs).toHaveLength(1);
  expect(pairs?.[0]).toMatchObject({
    from: { entry: first },
    to: { entry: second },
    students: new Set(["u", "v"]),
    teachers: new Set(["t"]),
  });
  const entry = data.after.entries[1];
  const issue = data.issues[0];
  if (!entry || !issue) throw new Error("Incomplete transfer fixture");
  entry.day_of_week = 2;
  expect(transferPairs(data)).toBeNull();
  entry.day_of_week = second.day_of_week;
  issue.entry_ids = ["a"];
  expect(transferPairs(data)).toBeNull();
});

it("blocks collisions, stale inputs, changed results and incomplete runs independently", () => {
  const data = preview();
  const result = {
    complete: true,
    can_accept: true,
    verification_complete: true,
  } as GenerationResult;
  const review = (revision = "candidate", current = "r") =>
    generationReviewState(data, result, revision, current);
  expect(review()).toMatchObject({ blocked: false, unknown: false });
  expect(review("different")).toMatchObject({ blocked: true, outdated: true });
  expect(review("candidate", "new")).toMatchObject({ blocked: true, stale: true });
  result.complete = false;
  expect(review().blocked).toBe(true);
  result.complete = true;
  data.issues = [
    { code: "room_transfer", severity: "warning" },
    { code: "room_conflict", severity: "error" },
  ] as TimetableIssue[];
  expect(review()).toMatchObject({
    blocked: true,
    unknown: false,
    risks: { errors: [data.issues[1]], preferences: [data.issues[0]] },
  });
});

function load(data: GenerationPreview) {
  vi.mocked(generationApi.preview).mockResolvedValue(data);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const model = {
    groupId: "class",
    teacherId: "teacher",
    week: { id: "A" },
    version: { id: "draft" },
    context: {},
    data: { overview: { revision: "r" } },
  } as unknown as Parameters<typeof useGenerationPreview>[0];
  return renderHook(() => useGenerationPreview(model, "run", 1, "candidate"), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  }).result;
}

it.each([
  "run",
  "before",
  "after",
])("rejects mismatched %s identity despite a matching result revision", async (part) => {
  const data = preview();
  if (part === "run") data.run_id = "other";
  else data[part as "before" | "after"].version = { ...data.before.version, id: "other" };
  const result = load(data);
  await waitFor(() => expect(result.current.query.isPending).toBe(false));
  expect(result.current.query.isError).toBe(true);
  expect(result.current.changes).toEqual([]);
});

it("locates the same change on either side, retaining search across both room codes", async () => {
  const result = load(preview());
  await waitFor(() => expect(result.current.query.isSuccess).toBe(true));
  expect(result.current.calendar.writable).toBe(false);
  expect(result.current.calendar.days).toHaveLength(7);
  for (const code of ["D101", "K201", "Novakova", "Missing"]) {
    act(() => result.current.setChangeSearch(code));
    expect(result.current.matchingChanges).toHaveLength(code === "Missing" ? 0 : 1);
  }
  act(() => result.current.locate("a", "before"));
  expect(result.current.selected).toEqual(first);
  expect(result.current.teacherId).toBe("");
  expect(result.current.calendar.days).toHaveLength(5);
  act(() => result.current.locate("moved"));
  expect(result.current.selected).toEqual(moved);
  expect(result.current.calendar.name("201", "rooms", "")).toBe("K201");
  expect(result.current.calendar.name("teacher", "users", "")).toBe("Marie Nováková");
  expect(result.current.calendar.name("class", "teaching_groups", "")).toBe("1.A");
});
