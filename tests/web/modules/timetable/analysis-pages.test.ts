import {
  findingPageSize,
  metricPageSize,
  readinessPageSize,
} from "@modules/timetable/planning/analysis/api";
import {
  type AnalysisPosition,
  useTimetableAnalysis,
} from "@modules/timetable/planning/analysis/hooks/useTimetableAnalysis";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { readTimetable } from "./query-fixture";
import { draft } from "./version-fixture";

vi.mock("@modules/timetable/workspace/hooks/usePlanningData", () => ({
  usePlanningData: () => ({
    loading: false,
    rows: (resource: string) => {
      switch (resource) {
        case "school_years":
          return [{ id: "year", starts_on: "2026-09-10", ends_on: "2027-09-01" }];
        case "classes":
          return [
            { id: "active", name: "2.A", school_year_id: "year" },
            { id: "previous", name: "2.A", school_year_id: "other-year" },
          ];
        case "users":
          return [{ id: "not-teaching", name: "Jiný vyučující" }];
        default:
          return [];
      }
    },
  }),
}));

const overview = draft();
const base = `/api/v1/timetable/timetable-versions/${overview.version.id}`;
const initial: AnalysisPosition = {
  metricView: "summary",
  audience: "teacher",
  entity: "school",
  entityId: "",
  metricPages: 1,
  findingPages: 1,
  target: { kind: "finding", key: "" },
  period: { from: "2026-10-23", to: "2026-10-26" },
};

function analysisScreen(position: Partial<AnalysisPosition> = {}) {
  let revision = "first";
  const { wrapper, calls } = readTimetable({
    [`${base}/overview`]: () => overview,
    "/api/v1/timetable/teaching-assignments": () => [{ id: "czech", consecutive_periods: 1 }],
    [`${base}/readiness`]: (query) => {
      const offset = Number(query.get("offset"));
      const limit = Number(query.get("limit"));
      return {
        revision,
        findings: Array.from({ length: offset ? 1 : limit }, (_, i) => ({
          code: String(i + offset),
        })),
        total: readinessPageSize + 1,
      };
    },
    [`${base}/analysis`]: (query) => {
      const page = (offset: number, size: number) =>
        Array.from({ length: offset ? 1 : size }, (_, i) => ({ code: String(i + offset) }));
      return {
        revision,
        metrics: page(Number(query.get("offset")), metricPageSize),
        issues: page(Number(query.get("issue_offset")), findingPageSize),
        total_metrics: metricPageSize + 1,
        total_issues: findingPageSize + 1,
      };
    },
  });
  const start = { ...initial, ...position };
  const { result } = renderHook(() => useTimetableAnalysis(overview.version.id, start), {
    wrapper,
  });
  return {
    result,
    changeRevision: () => {
      revision = "second";
    },
    queries: (endpoint = "analysis") =>
      calls.filter((url) => url.pathname === `${base}/${endpoint}`).map((url) => url.searchParams),
  };
}

it("shares the first request and pages findings independently from metrics", async () => {
  const { result, queries } = analysisScreen();
  await waitFor(() => expect(result.current.analysis.isSuccess).toBe(true));
  expect(queries()).toHaveLength(1);
  expect(Object.fromEntries(mustExist(queries()[0]))).toMatchObject({
    date_from: "2026-10-23",
    date_to: "2026-10-27",
    metric_group: "summary",
    entity_type: "school",
  });
  act(() => result.current.findings.continuation.onLoad());
  await waitFor(() => expect(result.current.position.findingPages).toBe(2));
  expect(result.current.position.metricPages).toBe(1);
  act(() => result.current.analysis.continuation.onLoad());
  await waitFor(() => expect(result.current.position.metricPages).toBe(2));
  expect(result.current.findings.data?.issues).toHaveLength(findingPageSize + 1);
  expect(result.current.analysis.data?.metrics).toHaveLength(metricPageSize + 1);
  expect(queries().map((q) => [Number(q.get("offset")), Number(q.get("issue_offset"))])).toEqual([
    [0, 0],
    [0, findingPageSize],
    [metricPageSize, 0],
  ]);
});

it.each(["analysis", "findings"] as const)("never mixes %s from two revisions", async (key) => {
  const { result, changeRevision } = analysisScreen();
  await waitFor(() => expect(result.current[key].continuation.hasMore).toBe(true));
  const first = result.current[key].continuation.loaded;
  changeRevision();
  act(() => result.current[key].continuation.onLoad());
  await waitFor(() => expect(result.current[key].continuation.changed).toBe(true));
  expect(result.current[key].continuation).toMatchObject({ failed: true, loaded: first });
  expect(result.current[key].data?.revision).toBe("first");
  act(() => result.current[key].continuation.onLoad());
  await waitFor(() => expect(result.current[key].continuation.loaded).toBe(first + 1));
  expect(result.current[key].data?.revision).toBe("second");
  expect(result.current[key].continuation.failed).toBe(false);
});

it("clips the allowed period to both the school year and the timetable validity", async () => {
  const { result, queries } = analysisScreen({ period: { from: "2026-09-09", to: "2026-09-10" } });
  await waitFor(() => expect(result.current.overview.loading).toBe(false));
  expect(result.current.lower).toBe("2026-09-10");
  expect(result.current.upper).toBe("2027-02-01");
  expect(result.current.valid).toBe(false);
  act(() => result.current.setPeriod({ from: "2027-01-31", to: "2027-02-01" }));
  expect(result.current.valid).toBe(false);
  expect(queries()).toEqual([]);
  act(() => result.current.setPeriod({ from: "2027-01-31", to: "2027-01-31" }));
  await waitFor(() => expect(result.current.analysis.isSuccess).toBe(true));
  expect(mustExist(queries()[0]).get("date_to")).toBe("2027-02-01");
});

it.each([
  ["teacher", "t", "teacher"],
  ["class", "active", "student"],
  ["group", "g", "student"],
] as const)("limits gaps to the selected %s and resets the selection on scope change", async (scope, id, audience) => {
  const { result, queries } = analysisScreen({ metricView: "gaps", entity: scope });
  await waitFor(() => expect(result.current.overview.loading).toBe(false));
  expect(result.current.options.map(([value]) => value)).toEqual([id]);
  expect(queries()).toEqual([]);
  act(() => result.current.setEntityId(id));
  await waitFor(() => expect(result.current.analysis.isSuccess).toBe(true));
  expect(Object.fromEntries(mustExist(queries()[0]))).toMatchObject({
    entity_id: id,
    metric_entity_type: audience,
    metric_code: "gaps",
    minimum_value: "1",
    metric_sort: "value_desc",
  });
  act(() => result.current.setScope("room"));
  expect(result.current.entityId).toBe("");
  expect(result.current.metricView).toBe("room_utilization");
  act(() => result.current.setEntityId("r"));
  await waitFor(() => expect(result.current.analysis.isSuccess).toBe(true));
  const room = queries().at(-1);
  expect(room?.get("metric_code")).toBe("room_utilization");
  expect(room?.has("minimum_value")).toBe(false);
  expect(room?.has("metric_entity_type")).toBe(false);
});

it("keeps readiness filters on retry and rejects pages from a newer revision", async () => {
  const { result, queries, changeRevision } = analysisScreen();
  await waitFor(() => expect(result.current.analysis.isSuccess).toBe(true));
  expect(queries("readiness")).toEqual([]);
  act(() => {
    result.current.setReadinessFilters({ status: "incomplete", cycle_week_id: "week-b" });
    result.current.setView("readiness");
  });
  await waitFor(() => expect(result.current.readiness.isSuccess).toBe(true));
  expect(Object.fromEntries(mustExist(queries("readiness")[0]))).toMatchObject({
    status: "incomplete",
    cycle_week_id: "week-b",
    limit: String(readinessPageSize),
  });
  changeRevision();
  act(() => result.current.readiness.continuation.onLoad());
  await waitFor(() => expect(result.current.readiness.continuation.changed).toBe(true));
  expect(result.current.readiness.data?.findings).toHaveLength(readinessPageSize);
  expect(mustExist(queries("readiness")[1]).get("offset")).toBe(String(readinessPageSize));
  act(() => result.current.readiness.continuation.onLoad());
  await waitFor(() =>
    expect(result.current.readiness.data?.findings).toHaveLength(readinessPageSize + 1),
  );
  expect(result.current.readiness.data?.revision).toBe("second");
  for (const query of queries("readiness")) {
    expect(query.get("status")).toBe("incomplete");
    expect(query.get("cycle_week_id")).toBe("week-b");
  }
  expect(queries()).toHaveLength(1);
});
