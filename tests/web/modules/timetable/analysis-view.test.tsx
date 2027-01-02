import type { TimetableMetric } from "@bod/api-client/types.gen";
import type { AnalysisPosition } from "@modules/timetable/planning/analysis/hooks/useTimetableAnalysis";

import { TimetableAnalysis } from "@modules/timetable/planning/analysis/views/TimetableAnalysis";
import { fireEvent, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { render } from "../../render";
import { readTimetable } from "./query-fixture";
import { draft, placement } from "./version-fixture";

vi.mock("@modules/timetable/workspace/hooks/usePlanningData", () => ({
  usePlanningData: () => ({ loading: false, errors: [], canSchool: true, rows: () => [] }),
}));

function openAnalysis(metrics: TimetableMetric[], position?: AnalysisPosition) {
  const overview = draft([
    placement("same-time-other-week", { cycle_week_id: "week-b" }),
    placement("target"),
  ]);
  const base = `/api/v1/timetable/timetable-versions/${overview.version.id}`;
  const { wrapper, calls } = readTimetable({
    [`${base}/overview`]: () => overview,
    "/api/v1/timetable/teaching-assignments": () => [{ id: "czech", consecutive_periods: 1 }],
    [`${base}/analysis`]: (query) => {
      const summary = query.get("metric_group") === "summary";
      const rows = summary ? metrics : [];
      return {
        complete: false,
        revision: overview.revision,
        scope: { rules: ["room_collisions"], unsupported_rules: [] },
        soft_penalty: 12,
        data_gaps: ["room_missing"],
        metrics: rows,
        total_metrics: rows.length,
        issues: [],
        total_issues: 0,
      };
    },
  });
  const onLocate = vi.fn();
  const remember = vi.fn<(value: AnalysisPosition | undefined) => void>();
  const view = render(
    <TimetableAnalysis
      embedded
      versionId={overview.version.id}
      position={position}
      onClose={vi.fn()}
      onLocate={onLocate}
      rememberPosition={remember}
    />,
    { wrapper },
  );
  return { calls, onLocate, remember, unmount: view.unmount };
}

function lessonCount(entry: string): TimetableMetric {
  return {
    code: "actual_lessons",
    status: "verified",
    value: 1,
    unit: "periods",
    sources: [{ cycle_week_id: "week-a", teaching_assignment_ids: ["czech"], entry_ids: [entry] }],
  };
}

it("locates the exact lesson and reports a removed source on return to analysis", async () => {
  const first = openAnalysis([lessonCount("target")]);
  fireEvent.click(await screen.findByRole("button", { name: "Hodiny" }));
  const detail = await screen.findByRole("dialog", { name: "Výuka v daném období" });
  expect(detail).toHaveTextContent("Český jazyk, 2.A");
  expect(detail).toHaveTextContent("08:00");
  fireEvent.click(within(detail).getByRole("button", { name: "Ukázat hodinu" }));
  expect(first.onLocate).toHaveBeenCalledWith("target", "week-a");
  const position = first.remember.mock.calls.at(-1)?.[0];
  if (!position) throw new Error("Missing return position");
  expect(position.target).toMatchObject({ kind: "metric", entryId: "target" });
  first.unmount();

  const reopened = openAnalysis([lessonCount("removed")], position);
  expect(await screen.findByText(/Původní hodina už mezi podklady metriky není/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Ukázat hodinu" })).toBeNull();
  expect(reopened.onLocate).not.toHaveBeenCalled();
});

it("distinguishes an incomplete calculation from a zero result and explains checked rules", async () => {
  openAnalysis([
    { code: "teacher_max_day_span", unit: "minutes", value: 425, status: "verified" },
    { code: "teacher_gap_periods", unit: "periods", value: null, status: "not_evaluated" },
  ]);
  expect(await screen.findByText("Výpočet má neúplné podklady")).toBeVisible();
  expect(screen.getByText("7 h 5 min")).toBeVisible();
  expect(screen.getByText("Nevyhodnoceno")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Jak se počítá" }));
  const details = await screen.findByRole("dialog", { name: "O výpočtu a úplnosti podkladů" });
  expect(details).toHaveTextContent("Kolize učeben");
});

it.each([
  ["student", 2, "gaps", "Pro tento výběr nejsou k zobrazení žádná okna"],
  ["teacher", 0, "day_span", "Pro tento rozsah nejsou metriky."],
] as const)("drills down to the correct daily metric for %s", async (audience, value, code, empty) => {
  const { calls } = openAnalysis([
    { code: `${audience}_gap_periods`, value, unit: "periods", status: "verified" },
  ]);
  fireEvent.click(await screen.findByRole("button", { name: "Rozebrat podle dnů" }));
  expect(await screen.findByText(empty)).toBeVisible();
  const query = calls.find((url) => url.searchParams.get("metric_code") === code)?.searchParams;
  expect(query?.get("metric_entity_type")).toBe(audience);
  expect(query?.get("minimum_value")).toBe(value ? "1" : null);
});
