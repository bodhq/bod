import type { GenerationResult, GenerationRunRead } from "@bod/api-client/types.gen";

import "@modules/timetable/i18n";
import {
  GenerationProgress,
  ProposalAdvice,
} from "@modules/timetable/planning/generation/components/GenerationProgress";
import {
  generationFailureMessage,
  generationStatus,
} from "@modules/timetable/planning/generation/status";
import { lunchMinutes, lunchOverlap } from "@modules/timetable/planning/preferences/lunch-example";
import { screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

it("distinguishes an unexpected worker exit from a service shutdown", () => {
  const run = { status: "interrupted", error_reason: "worker_process_exited" } as GenerationRunRead;
  expect(generationFailureMessage(run)).toBe("generator.error.worker_process_exited");
  expect(generationFailureMessage({ ...run, error_reason: "worker_stopped" })).toBe(
    "generator.error.worker_stopped",
  );
});

it("keeps unplaced periods and missing rooms ahead of timing and preferences", () => {
  const run = {
    id: "run",
    timetable_version_id: "v",
    revision: "initial",
    created_by: "scheduler",
    created_at: "2026-12-29T10:00:00Z",
    cancel_requested: false,
    evaluated_nodes: 0,
    error_reason: null,
    finished_at: null,
    heartbeat_at: null,
    status: "running",
    attempt: 1,
    request: { time_limit_seconds: 60 },
    started_at: "2026-12-29T10:00:00Z",
  } satisfies GenerationRunRead;
  const result = {
    placed_periods: 30,
    required_periods: 34,
    complete: false,
    quality_history: [{ missing_rooms: 2 }],
  } as GenerationResult;
  const view = render(<GenerationProgress run={run} result={result} />);
  expect(
    screen
      .getAllByRole("definition")
      .slice(0, 3)
      .map((el) => el.textContent),
  ).toEqual(["30 z 34", "4", "2"]);
  expect(screen.getByRole("progressbar")).toHaveAttribute("value", "30");
  view.rerender(
    <GenerationProgress
      run={run}
      result={{ ...result, placed_periods: 34, quality_history: [] }}
    />,
  );
  expect(screen.getByText("Zbývá umístit").nextElementSibling).toHaveTextContent("0");
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.queryByText("Hodiny bez učebny")).toBeNull();
});

it("requires review even when every period has a slot if a room or verification is missing", () => {
  const run = { status: "succeeded" } as GenerationRunRead;
  const result = {
    complete: true,
    can_accept: true,
    verification_complete: true,
    confirmation_required: false,
    quality_history: [{ missing_rooms: 0 }],
  } as GenerationResult;
  expect(generationStatus(run, result)).toBe("generator.succeeded");
  expect(generationStatus(run, { ...result, verification_complete: false })).toBe(
    "generator.checkProposal",
  );
  expect(generationStatus(run, { ...result, confirmation_required: true })).toBe(
    "generator.checkProposal",
  );
  const missing = {
    ...result,
    quality_history: [{ ...mustExist(mustExist(result.quality_history)[0]), missing_rooms: 2 }],
  };
  expect(generationStatus(run, missing)).toBe("generator.checkProposal");
  expect(generationStatus(run, missing, true)).toBe("generator.stale");
});

it("distinguishes a free bell period from the actual lunch interval", () => {
  const slots = [{ start_time: "10:55:00", end_time: "11:40:00" }];
  const start = lunchMinutes("11:00");
  expect(lunchOverlap(slots, start, start + 30)).toEqual({ from: 655, to: 700 });
  expect(lunchOverlap(slots, 700, 730)).toBeUndefined();
  expect(lunchOverlap(slots, 655, 685)).toBeUndefined();
});

it("ranks combined penalties and gives verification priority over zero penalty", () => {
  const result = {
    complete: true,
    verification_complete: true,
    issues: [],
    soft_penalty: 9,
    score_breakdown: [
      { code: "gaps", penalty: 3 },
      { code: "late_end", penalty: 4 },
      { code: "gaps", penalty: 2 },
    ],
  } as unknown as GenerationResult;
  const view = render(<ProposalAdvice result={result} />);
  expect(screen.getByText(/Okna mezi hodinami/)).toBeVisible();
  view.rerender(<ProposalAdvice result={{ ...result, optimality_proven: true }} />);
  expect(screen.getByText(/Pro nastavené váhy/)).toBeVisible();
  const zero = { ...result, soft_penalty: 0 };
  view.rerender(<ProposalAdvice result={zero} />);
  expect(screen.getByText(/Další hledání/)).toBeVisible();
  view.rerender(<ProposalAdvice result={{ ...zero, verification_complete: false }} />);
  expect(screen.getByText(/Před převzetím/)).toBeVisible();
  view.rerender(
    <ProposalAdvice
      result={{ ...zero, quality_history: [{ missing_rooms: 1 }] } as GenerationResult}
    />,
  );
  expect(screen.getByText(/chybějící učebny/)).toBeVisible();
});
