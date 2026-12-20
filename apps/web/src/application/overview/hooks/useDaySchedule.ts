import type { ContentState } from "@bod/core";
import type { UseQueryResult } from "@tanstack/react-query";

import { addDays } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useOverviewApis } from "../api";
import { chronologicalSchedule } from "../day";

type Source = "regular" | "extra" | "journal";
type Sources = Partial<Record<Source, UseQueryResult>>;

export function dayContent<T>(items: T[], sources: Sources) {
  const queries = Object.values(sources).filter((query): query is UseQueryResult => !!query);
  const failed = queries.filter((query) => query.isError);
  const issue = (Object.keys(sources) as Source[]).find((key) => sources[key]?.isError);
  const content: ContentState<T[]> = queries.some((query) => query.isPending)
    ? { status: "loading" }
    : { status: "ready", data: items, refreshing: queries.some((query) => query.isFetching) };
  return {
    content,
    issue,
    retryContent: () => Promise.all(failed.map((query) => query.refetch())),
  };
}

export function useExtraLessons(day: string, to: string, enabled: boolean, student = "") {
  const { timetable } = useOverviewApis();
  return useQuery({
    ...(timetable?.timetableQueries.extras?.(day, to, student) ?? {
      queryKey: ["overview", "no-extras"],
      queryFn: () => Promise.reject(new Error("timetableQueries.extras")),
      retry: false,
    }),
    enabled,
  });
}

export function useDaySchedule(
  day: string,
  enabled: boolean,
  scope: { student: string } | { teacher: string },
) {
  const { timetable } = useOverviewApis();
  const student = "student" in scope ? scope.student : "";
  const to = addDays(day, 8);
  const regular = useQuery({
    ...(timetable?.timetableQueries.week(day, to, student) ?? {
      queryKey: ["overview", "no-timetable"],
    }),
    enabled,
  });
  const extra = useExtraLessons(day, to, enabled, student);
  // spravce muze dostat i hodiny ostatnich ucitelu
  const own = (lesson: { teacher_id: string }) =>
    "student" in scope || lesson.teacher_id === scope.teacher;
  const planned = enabled ? chronologicalSchedule((regular.data ?? []).filter(own)) : [];
  const extras = (enabled ? (extra.data ?? []) : []).filter(
    (lesson) => own(lesson) && lesson.status === "published",
  );
  return { planned, extras, sources: enabled ? { regular, extra } : {} };
}
