import type { GenerationPreview } from "@bod/api-client/types.gen";

import "@modules/timetable/i18n";
import { useGeneration } from "@modules/timetable/planning/generation/hooks/useGeneration";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

const api = vi.hoisted(() => ({
  runs: vi.fn(),
  run: vi.fn(),
  generate: vi.fn(),
  acceptRun: vi.fn(),
  cancelRun: vi.fn(),
  restartRun: vi.fn(),
  capabilities: vi.fn(),
}));
const readiness = vi.hoisted(() => vi.fn());
const confirm = vi.hoisted(() => vi.fn());
vi.mock("@modules/timetable/planning/generation/api", () => ({ generationApi: api }));
vi.mock("@modules/timetable/planning/analysis/api", () => ({ getSchoolReadiness: readiness }));
vi.mock("@core/hooks/useQueryValue", async () => {
  const { useState } = await import("react");
  return { useQueryValue: () => useState("") };
});
vi.mock("@core/ui/overlays/ConfirmProvider", async (original) => ({
  ...(await original<typeof import("@core/ui/overlays/ConfirmProvider")>()),
  useConfirm: () => confirm,
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const run = {
  id: "run",
  attempt: 1,
  timetable_version_id: "draft",
  revision: "r",
  status: "succeeded",
  has_result: true,
};
const proposal = {
  run,
  result_revision: "chosen",
  result: {
    complete: true,
    can_accept: true,
    verification_complete: true,
    confirmation_required: true,
  },
};
const assignments = ["math", "music", "art", "english"].map((id) => ({
  id,
  teaching_assignment_id: id,
}));
const weeks = [{ id: "A", code: "A" }];
const workloads = assignments.map((row) => ({
  teaching_assignment_id: row.id,
  cycle_week_id: "A",
  scheduled_periods: 1,
  remaining_periods: 2,
  required_periods: 3,
}));
const blocks = {
  teaching_blocks: [
    { id: "one", cycle_week_id: "A" },
    { id: "two", cycle_week_id: "A" },
    { id: "outside", cycle_week_id: "B" },
  ],
  teaching_block_members: [
    ["one", "math"],
    ["one", "music"],
    ["two", "music"],
    ["two", "art"],
    ["outside", "art"],
    ["outside", "english"],
  ].map(([block_id, teaching_assignment_id]) => ({ block_id, teaching_assignment_id })),
};

function studio() {
  const model = {
    selected: assignments[0],
    groupId: "class",
    teacherId: "",
    visibleAssignments: assignments.slice(0, 1),
    assignments,
    weeks,
    writable: true,
    version: { id: "draft", name: "Draft" },
    data: {
      weeks,
      assignments,
      workloads,
      overview: {
        revision: "r",
        assignments,
        workloads,
        cycle_weeks: weeks,
        time_slots: [{ id: "slot" }],
      },
    },
    planning: { rows: (key: keyof typeof blocks) => blocks[key] },
  } as unknown as Parameters<typeof useGeneration>[0];
  api.capabilities.mockResolvedValue({
    modes: ["fill", "improve"],
    max_time_limit_seconds: 300,
    max_selected_assignments: 4,
    max_cycle_weeks: 1,
  });
  api.runs.mockResolvedValue([]);
  api.run.mockResolvedValue(proposal);
  readiness.mockResolvedValue({ total: 0, findings: [], revision: "r" });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useGeneration(model), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  }).result;
}

it("includes linked workloads transitively without adding a block from another week", async () => {
  const result = studio();
  await waitFor(() => expect(result.current.valid).toBe(true));
  act(() => result.current.setScope("selected"));
  expect(result.current.selectedCount).toBe(3);
  expect(result.current.linkedAssignments.map((row) => row.id)).toEqual(["music", "art"]);
  expect(result.current.weekTotals).toEqual([
    { id: "A", code: "A", placed: 3, remaining: 6, required: 9 },
  ]);
  expect(result.current.budgets).toEqual([1, 5]);
  act(() => result.current.setBudget("30"));
  expect(result.current.valid).toBe(false);
  act(() => result.current.setBudget("5"));
  api.generate.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(run);
  act(() => result.current.start.mutate());
  await waitFor(() => expect(result.current.start.isError).toBe(true));
  act(() => result.current.start.mutate());
  await waitFor(() => expect(result.current.runId).toBe("run"));
  expect(mustExist(api.generate.mock.calls[0])[0]).toEqual({
    path: { version_id: "draft" },
    body: {
      mode: "fill",
      teaching_assignment_ids: ["math"],
      time_limit_seconds: 300,
      expected_revision: "r",
      command_id: expect.any(String),
    },
  });
  expect(api.generate.mock.calls[0]).toEqual(api.generate.mock.calls[1]);
});

it("resumes a run created in a second tab before sending another command", async () => {
  const result = studio();
  await waitFor(() => expect(result.current.valid).toBe(true));
  api.runs.mockResolvedValue([{ ...run, status: "running" }]);
  act(() => result.current.start.mutate());
  await waitFor(() => expect(result.current.runId).toBe("run"));
  expect(api.generate).not.toHaveBeenCalled();
});

it("refuses to merge capacity checks across revisions", async () => {
  readiness
    .mockResolvedValueOnce({ total: 2, findings: [{ resource_id: "a" }], revision: "r" })
    .mockResolvedValueOnce({ total: 2, findings: [{ resource_id: "b" }], revision: "other" });
  const result = studio();
  await waitFor(() => expect(result.current.readiness.isError).toBe(true));
  expect(result.current.valid).toBe(false);
  expect(readiness.mock.calls.map((call) => call[1])).toEqual([0, 1]);
});

it("rejects a run from a different URL even when the version matches", async () => {
  api.run.mockResolvedValueOnce({ ...proposal, run: { ...run, id: "another" } });
  const result = studio();
  act(() => result.current.setRunId("run"));
  await waitFor(() => expect(result.current.result.isPending).toBe(false));
  expect(result.current.result.isError).toBe(true);
  expect(result.current.canAccept).toBe(false);
});

it("binds confirmation to the reviewed run even if two proposals have identical placements", async () => {
  const result = studio();
  act(() => result.current.setRunId("run"));
  await waitFor(() => expect(result.current.result.isSuccess).toBe(true));
  const snapshot = { version: { id: "draft" }, entries: [], assignments: [] };
  const data = {
    before: snapshot,
    after: snapshot,
    issues: [],
    run_id: "run",
    result_revision: "chosen",
    input_revision: "r",
    current_revision: "r",
  } as unknown as GenerationPreview;
  act(() => result.current.setReviewedPreview({ ...data, run_id: "other" }));
  expect(result.current.canAccept).toBe(false);
  act(() => result.current.act("accept"));
  expect(confirm).not.toHaveBeenCalled();
  act(() => result.current.setReviewedPreview(data));
  expect(result.current.canAccept).toBe(true);
  act(() => result.current.act("accept"));
  expect(api.acceptRun).not.toHaveBeenCalled();
  api.acceptRun.mockResolvedValue({ revision: "new" });
  await act(async () => {
    await mustExist(confirm.mock.calls[0])[0].onConfirm();
  });
  expect(api.acceptRun).toHaveBeenCalledExactlyOnceWith({
    path: { run_id: "run" },
    body: {
      confirm_warnings: true,
      result_revision: "chosen",
      expected_revision: "r",
      command_id: expect.any(String),
    },
  });
  expect(result.current.inputs.revision).toBe("new");
  act(() => result.current.newDraft());
  expect(result.current.reviewedPreview).toBeNull();
  expect(result.current.runId).toBe("");
});
