import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ContentState } from "@bod/core";

import { type ReactNode, useState } from "react";

import { lessonPhase } from "../day";

export interface DayLesson {
  id: string;
  title: string;
  starts: string;
  ends: string;
  room?: string | null;
  person?: string | null;
  changed?: boolean;
  extra?: boolean;
  recordStatus?: "signed" | "draft" | "missing";
  action?: ReactNode;
  source?: ScheduleLesson;
}

export function useDayLessons(
  state: ContentState<readonly DayLesson[]>,
  now: number | null,
  issue: boolean,
) {
  const [expanded, setExpanded] = useState(false);
  // po otevreni dne uz tikani hodin nesmi schovat radek pod kurzorem nebo klavesnici
  const [openedAt] = useState(now);
  const complete = !issue && state.status === "ready" && state.refreshError == null;
  const lessons = state.status === "ready" ? state.data : [];
  const first =
    complete && openedAt != null
      ? lessons.findIndex((lesson) => Date.parse(lesson.ends) > openedAt)
      : -1;
  const earlier = first > 0 ? lessons.slice(0, first) : [];
  const missing = earlier.filter((lesson) => lesson.recordStatus === "missing").length;
  const drafts = earlier.filter((lesson) => lesson.recordStatus === "draft").length;
  const phase = (lesson: DayLesson) => lessonPhase(lesson.starts, lesson.ends, now ?? null);
  const current = (lesson: DayLesson) => phase(lesson) === "current";
  const next =
    complete && now != null && !lessons.some(current)
      ? lessons.find((lesson) => phase(lesson) === "upcoming")?.starts
      : undefined;

  const visible =
    state.status === "ready" && first > 0 && !expanded
      ? { ...state, data: lessons.slice(first) }
      : state;
  return {
    expanded,
    toggle: () => setExpanded((value) => !value),
    earlier: earlier.length,
    missing,
    drafts,
    current,
    next,
    visible,
  };
}
