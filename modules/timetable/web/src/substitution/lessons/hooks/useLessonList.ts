import type { ScheduleLesson } from "@bod/api-client/types.gen";

import { schoolDay, useQueryValue } from "@bod/core";
import { useMemo, useState } from "react";

import { lessonMatcher } from "../../../schedule/entities";
import { needsSubstitution, substitutionLessonKey } from "../model";

const pageSize = 20;

export function useLessonList(
  lessons: ScheduleLesson[],
  search: string,
  selected: string[],
  clearSearch: () => void,
) {
  const [focus, setFocus] = useQueryValue("focusLesson");
  const selection = new Set(selected);
  const chosen = lessons.filter((lesson) => selection.has(substitutionLessonKey(lesson)));
  const lists = useMemo(() => {
    const all = lessons
      .filter(lessonMatcher(search))
      .sort(
        (a, b) =>
          Date.parse(a.starts_at) - Date.parse(b.starts_at) ||
          a.group_name.localeCompare(b.group_name),
      );
    return {
      all,
      changed: all.filter((lesson) => lesson.change_type),
      needs: all.filter(needsSubstitution),
    };
  }, [lessons, search]);
  const [filter, setMode] = useState<keyof typeof lists | "selected">(() =>
    lessons.some(needsSubstitution) ? "needs" : "all",
  );
  const mode = focus
    ? ("focus" as const)
    : filter === "selected" && !chosen.length
      ? ("all" as const)
      : filter;
  const [page, setPage] = useState({ scope: "", offset: 0 });
  const matching =
    mode === "focus"
      ? lists.all.filter((lesson) => substitutionLessonKey(lesson) === focus)
      : mode === "selected"
        ? lists.all.filter((lesson) => selection.has(substitutionLessonKey(lesson)))
        : lists[mode];
  const scope = JSON.stringify([mode, search, focus]);
  const offset = page.scope === scope && page.offset < matching.length ? page.offset : 0;
  const hidden =
    chosen.length -
    matching.filter((lesson) => selection.has(substitutionLessonKey(lesson))).length;
  const days = new Map<string, ScheduleLesson[]>();
  for (const lesson of matching.slice(0, offset + pageSize)) {
    const day = schoolDay(lesson.starts_at);
    const group = days.get(day) ?? [];
    group.push(lesson);
    days.set(day, group);
  }
  function changeFilter(value: typeof mode) {
    if (value === "focus") return;
    if (value === "selected") clearSearch();
    setMode(value);
    setPage({ scope: "", offset: 0 });
    if (focus) setFocus("", {}, { replace: true });
  }
  return {
    selection,
    chosen,
    lists,
    mode,
    changeFilter,
    hidden,
    days,
    matching,
    continuation: {
      offset,
      total: matching.length,
      pageSize,
      onChange: (value: number) => setPage({ scope, offset: value }),
    },
  };
}
