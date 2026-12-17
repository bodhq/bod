import type { TimetableAnalysis } from "@bod/api-client/types.gen";
import type { ReadinessFilters } from "../api";

import { addDays, isSchoolDate, monday, rowLabel, today, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningData } from "../../../workspace/hooks/usePlanningData";
import { useVersionOverview } from "../../versions/hooks/useVersionOverview";
import { getSchoolReadiness, getTimetableAnalysis } from "../api";

export type AnalysisEntity = "school" | "class" | "group" | "teacher" | "room";

export function useTimetableAnalysis(versionId: string) {
  const overview = useVersionOverview(versionId);
  const planning = usePlanningData({
    collections: ["school_years", "classes", "rooms"],
    includeDirectory: true,
    schoolYearId: overview.overview?.plan.school_year_id,
  });
  const [view, setView] = useState("metrics");
  const [metricView, setMetricView] = useState("summary");
  const [audience, setAudience] = useState<"teacher" | "student">("teacher");
  const dailyMetric = metricView === "gaps" || metricView === "day_span";
  const [entity, setEntity] = useState<AnalysisEntity>("school");
  const metricEntity =
    entity === "teacher"
      ? "teacher"
      : entity === "class" || entity === "group"
        ? "student"
        : audience;
  const [entityId, setEntityId] = useState("");
  const [issueOffset, setIssueOffset] = useState(0);
  const [offset, setOffset] = useState(0);
  const [readinessOffset, setReadinessOffset] = useState(0);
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
  const [chosenPeriod, setChosenPeriod] = useState<{ from: string; to: string } | null>(null);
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
    period.from,
    exclusiveEnd,
    entity,
    entityId,
    offset,
    metricView,
    metricEntity,
  ];
  const analysis = useQuery<TimetableAnalysis>({
    queryKey: [...analysisScope, issueOffset],
    placeholderData: (previous, previousQuery) =>
      JSON.stringify(previousQuery?.queryKey.slice(0, -1)) === JSON.stringify(analysisScope)
        ? previous
        : undefined,
    queryFn: ({ signal }) =>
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
  const readiness = useQuery({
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
  });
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
    names,
    view,
    setView,
    metricView,
    dailyMetric,
    metricEntity,
    setMetricView: (value: string) => {
      setMetricView(value);
      setIssueOffset(0);
      setOffset(0);
    },
    setAudience: (value: "teacher" | "student") => {
      setAudience(value);
      setIssueOffset(0);
      setOffset(0);
    },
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
    setReadinessFilters: (value: ReadinessFilters) => {
      setReadinessFilters(value);
      setReadinessOffset(0);
    },
    offset,
    setOffset,
    issueOffset,
    setIssueOffset,
    readinessOffset,
    setReadinessOffset,
    setPeriod: (value: { from: string; to: string }) => {
      setChosenPeriod(value);
      setOffset(0);
      setIssueOffset(0);
    },
    setScope: (value: AnalysisEntity) => {
      setEntity(value);
      if (value === "room" && (dailyMetric || metricView === "summary"))
        setMetricView("room_utilization");
      setEntityId("");
      setOffset(0);
      setIssueOffset(0);
    },
    setEntityId: (value: string) => {
      setEntityId(value);
      setOffset(0);
      setIssueOffset(0);
    },
  };
}
