import type { TimetableAnalysis } from "@bod/api-client/types.gen";
import type { ReadinessFilters } from "../api";

import {
  addDays,
  isSchoolDate,
  monday,
  rowLabel,
  today,
  usePageSeries,
  workspaceKey,
} from "@bod/core";
import { useState } from "react";

import { usePlanningData } from "../../../workspace/hooks/usePlanningData";
import { useVersionOverview } from "../../versions/hooks/useVersionOverview";
import {
  findingPageSize,
  getSchoolReadiness,
  getTimetableAnalysis,
  metricPageSize,
  readinessPageSize,
} from "../api";

export type AnalysisEntity = "school" | "class" | "group" | "teacher" | "room";

export type AnalysisPosition = {
  metricView: string;
  audience: "teacher" | "student";
  entity: AnalysisEntity;
  entityId: string;
  metricPages: number;
  findingPages: number;
  target: { kind: "finding"; key: string } | { kind: "metric"; key: string; entryId: string };
  period: { from: string; to: string };
};

export function useTimetableAnalysis(versionId: string, initial?: AnalysisPosition) {
  const overview = useVersionOverview(versionId);
  const planning = usePlanningData({
    collections: ["school_years", "classes", "rooms"],
    includeDirectory: true,
    schoolYearId: overview.overview?.plan.school_year_id,
  });
  const [view, setView] = useState("metrics");
  const [metricView, setMetricView] = useState(initial?.metricView ?? "summary");
  const [audience, setAudience] = useState<"teacher" | "student">(initial?.audience ?? "teacher");
  const dailyMetric = metricView === "gaps" || metricView === "day_span";
  const [entity, setEntity] = useState<AnalysisEntity>(initial?.entity ?? "school");
  const metricEntity =
    entity === "teacher"
      ? "teacher"
      : entity === "class" || entity === "group"
        ? "student"
        : audience;
  const [entityId, setEntityId] = useState(initial?.entityId ?? "");

  const [readinessFilters, setReadinessFilters] = useState<ReadinessFilters>({});
  const version = overview.overview?.version;
  const year = planning
    .rows("school_years")
    .find((row) => row.id === overview.overview?.plan.school_year_id);
  const starts = [version?.valid_from, year?.starts_on]
    .filter((value): value is string => typeof value === "string" && !!value)
    .sort();
  const ends = [version?.valid_to, year?.ends_on]
    .filter((value): value is string => typeof value === "string" && !!value)
    .sort();
  const lower = starts.at(-1) ?? "";
  const upper = ends[0] ?? "";
  const week = monday(today());
  const start =
    lower && week < lower ? lower : upper && week >= upper ? lower || addDays(upper, -7) : week;
  const end = upper && addDays(start, 7) > upper ? upper : addDays(start, 7);
  const [chosenPeriod, setChosenPeriod] = useState<AnalysisPosition["period"] | null>(
    initial?.period ?? null,
  );
  const period = chosenPeriod ?? { from: start, to: addDays(end, -1) };
  const exclusiveEnd = isSchoolDate(period.to) ? addDays(period.to, 1) : "";
  const valid =
    isSchoolDate(period.from) &&
    !!exclusiveEnd &&
    period.from < exclusiveEnd &&
    (!lower || period.from >= lower) &&
    (!upper || exclusiveEnd <= upper);
  const analysisScope = [
    ...workspaceKey,
    "timetable-analysis",
    versionId,
    overview.overview?.revision,
    period.from,
    exclusiveEnd,
    entity,
    entityId,
    metricView,
    metricEntity,
  ];
  const analysisOptions = (offset: number, issueOffset: number) => ({
    queryKey: [...analysisScope, offset, issueOffset],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      getTimetableAnalysis(
        versionId,
        {
          date_from: period.from,
          date_to: exclusiveEnd,
          entity_type: entity,
          ...(entity !== "school" ? { entity_id: entityId } : {}),
          offset,
          issue_offset: issueOffset,
          metric_group: metricView === "summary" ? "summary" : "all",
          ...(!["summary", "all"].includes(metricView) ? { metric_code: metricView } : {}),
          ...(metricView === "room_utilization" ? { metric_sort: "value_desc" as const } : {}),
          ...(dailyMetric
            ? {
                metric_entity_type: metricEntity,
                metric_sort: "value_desc" as const,
                ...(metricView === "gaps" ? { minimum_value: 1 } : {}),
              }
            : {}),
        },
        signal,
      ),
    enabled:
      view === "metrics" &&
      !!version &&
      !planning.loading &&
      valid &&
      (entity === "school" || !!entityId),
  });
  const analysis = usePageSeries<TimetableAnalysis>((offset) => analysisOptions(offset, 0), {
    initialPages: initial?.metricPages,
    size: metricPageSize,
    revision: (page) => page.revision,
    count: (p) => p.metrics.length,
    total: (p) => p.total_metrics,
    merge: (pages) => ({ ...pages[0], metrics: pages.flatMap((p) => p.metrics) }),
  });
  const findings = usePageSeries<TimetableAnalysis>((offset) => analysisOptions(0, offset), {
    initialPages: initial?.findingPages,
    size: findingPageSize,
    revision: (page) => page.revision,
    count: (p) => p.issues.length,
    total: (p) => p.total_issues,
    merge: (pages) => ({ ...pages[0], issues: pages.flatMap((p) => p.issues) }),
  });
  const readiness = usePageSeries(
    (readinessOffset) => ({
      queryKey: [
        ...workspaceKey,
        "timetable-readiness",
        versionId,
        readinessOffset,
        readinessFilters,
      ],
      queryFn: ({ signal }) =>
        getSchoolReadiness(versionId, readinessOffset, signal, readinessFilters),
      enabled: view === "readiness",
    }),
    {
      size: readinessPageSize,
      revision: (page) => page.revision,
      count: (p) => p.findings.length,
      total: (p) => p.total,
      merge: (pages) => ({ ...pages[0], findings: pages.flatMap((p) => p.findings) }),
    },
  );
  const names: Record<string, Record<string, string>> = {
    ...overview.names,
    users: {
      ...overview.names.users,
      ...Object.fromEntries(planning.rows("users").map((row) => [String(row.id), rowLabel(row)])),
    },
    classes: Object.fromEntries(
      planning
        .rows("classes")
        .filter((row) => row.school_year_id === overview.overview?.plan.school_year_id)
        .map((row) => [String(row.id), rowLabel(row)]),
    ),
    rooms: {
      ...overview.names.rooms,
      ...Object.fromEntries(planning.rows("rooms").map((row) => [String(row.id), rowLabel(row)])),
    },
  };
  const choices =
    entity === "school"
      ? {}
      : (names[
          { class: "classes", group: "teaching_groups", teacher: "users", room: "rooms" }[entity]
        ] ?? {});
  const teacherIds = new Set(overview.assignments.map((row) => row.teacher_id));
  const options = Object.entries(choices).filter(
    ([id]) => entity !== "teacher" || teacherIds.has(id),
  );
  return {
    overview,
    planning,
    position: {
      metricView,
      audience,
      entity,
      entityId,
      metricPages: Math.max(1, Math.ceil(analysis.continuation.loaded / metricPageSize)),
      findingPages: Math.max(1, Math.ceil(findings.continuation.loaded / findingPageSize)),
      period,
    },
    names,
    view,
    setView,
    metricView,
    dailyMetric,
    metricEntity,
    setMetricView,
    setAudience,
    entity,
    entityId,
    options,
    period,
    valid,
    lower,
    upper,
    analysis,
    readiness,
    readinessFilters,
    setReadinessFilters,
    findings,
    setPeriod: (value: { from: string; to: string }) => {
      setChosenPeriod(value);
    },
    setScope: (value: AnalysisEntity) => {
      setEntity(value);
      if (value === "room" && (dailyMetric || metricView === "summary"))
        setMetricView("room_utilization");
      setEntityId("");
    },
    setEntityId,
  };
}
