import type { GenerationResult, GenerationRunRead } from "@bod/api-client/types.gen";

import "@modules/timetable/i18n";
import { QualityHistory } from "@modules/timetable/planning/generation/components/QualityHistory";
import {
  generationDescription,
  generationFailureMessage,
  generationStatus,
} from "@modules/timetable/planning/generation/status";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { render } from "../../render";

afterEach(cleanup);
const stamp = "2026-09-10T09:00:00Z";
const run: GenerationRunRead = {
  id: "run",
  timetable_version_id: "v",
  revision: "initial",
  created_by: "scheduler",
  created_at: stamp,
  started_at: stamp,
  finished_at: null,
  heartbeat_at: null,
  status: "running",
  attempt: 1,
  request: {},
  evaluated_nodes: 1,
  cancel_requested: false,
  error_reason: null,
};
const result = {
  complete: true,
  can_accept: true,
  verification_complete: true,
  soft_penalty: 12,
} as GenerationResult;

it.each([
  ["cancelled", null, "savedAfterStop"],
  ["interrupted", null, "savedAfterInterruption"],
  ["timed_out", "time_limit", "savedAfterTime"],
  ["timed_out", "node_limit", "savedAfterLimit"],
  ["succeeded", "improvement_budget", "savedAfterBudget"],
  ["succeeded", null, "readyHint"],
] as const)("only offers a usable saved proposal for %s / %s", (status, termination_reason, hint) => {
  const end = { ...run, status, termination_reason };
  expect(generationDescription(end, result, false)).toBe("generator." + hint);
  expect(generationDescription(end, result, true)).toBeUndefined();
  expect(generationDescription(end, { ...result, can_accept: false }, false)).toBeUndefined();
  expect(generationStatus({ ...end, accepted_at: stamp }, result, true)).toBe("commands.applied");
});

it("distinguishes a stopped search without a proposal from a pending stop", () => {
  expect(generationStatus({ ...run, status: "timed_out", termination_reason: "node_limit" })).toBe(
    "generator.nodeLimit",
  );
  const stopping = { ...run, cancel_requested: true };
  expect(generationStatus(stopping)).toBe("generator.cancelRequested");
  expect(generationDescription(stopping, result, false)).toBeUndefined();
  const waiting = { ...run, status: "queued" as const };
  expect(generationStatus(waiting)).toBe("generator.phase.queued");
  expect(generationDescription(waiting, null, false)).toBe("generator.queuedHint");
});

it("shows strategy changes only when a verified proposal can still improve", () => {
  const progress = { cycle: 2, changed_at: stamp, phase: "local_search" as const };
  const active = { ...run, search_progress: progress };
  expect(generationDescription(active, result, false)).toBe("generator.strategyChange");
  expect(generationDescription(active, { ...result, soft_penalty: 0 }, false)).toBeUndefined();
  expect(
    generationStatus({ ...run, search_progress: { ...progress, phase: "seeding" } }, result),
  ).toBe("generator.preparingNext");
  expect(generationDescription(run, null, false)).toBe("generator.runningHint");
  expect(generationDescription(run, result, false, 0)).toBe("generator.existingBaseline");
  expect(generationDescription(run, result, false, 1)).toBe("generator.improvingHint");
});

it.each([
  ["teacher_invalid", "teacher"],
  ["block_length", "block"],
  ["assignment_limit", "limits"],
  ["worker_lease_expired", "worker_stopped"],
  ["solver_failure", "solver_failure"],
  ["constructor", "unknown"],
])("maps %s to actionable failure feedback", (error_reason, message) => {
  expect(generationFailureMessage({ ...run, error_reason })).toBe("generator.error." + message);
});

const point = (soft_penalty: number, recorded_at = stamp) => ({
  recorded_at,
  soft_penalty,
  complete: true,
  missing_rooms: 0,
});

it("keeps the selected proposal when the chart updates and resumes live on blur", () => {
  const points = [point(12), point(9), point(6, "2026-09-10T09:00:01Z")];
  const view = render(<QualityHistory active points={points} />);
  const slider = screen.getByRole("slider");
  fireEvent.change(slider, { target: { value: "1" } });
  expect(slider).toHaveAttribute("aria-valuetext", expect.stringContaining("Návrh 2 z 3"));
  view.rerender(<QualityHistory active points={[...points, point(4, "2026-09-10T09:00:02Z")]} />);
  expect(slider).toHaveAttribute("aria-valuetext", expect.stringContaining("Návrh 2 z 4"));
  fireEvent.blur(slider);
  expect(slider).toHaveAttribute("aria-valuetext", expect.stringContaining("Návrh 4 z 4"));
});

it("omits meaningless axes for a constant score and hides empty history", () => {
  const view = render(<QualityHistory active={false} points={[point(0), point(0)]} />);
  expect(screen.queryByRole("slider")).toBeNull();
  expect(screen.getByText("0")).toBeVisible();
  view.rerender(<QualityHistory active points={[]} />);
  expect(screen.queryByRole("figure")).toBeNull();
});
