import type { ExtraPublicRead } from "@bod/api-client/types.gen";

import {
  addDays,
  personIdFor,
  schoolDay,
  useAuthUser,
  usePermissions,
  useReferenceNames,
  useSchoolDay,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useModuleLink } from "../../hooks/useModuleLink";
import { useOverviewApis } from "../api";
import { bySchoolDay, teachingDay, teachingDayTitle } from "../day";
import { dayContent, useDaySchedule } from "./useDaySchedule";
import { useWeek } from "./useWeek";

type TeacherPage = ReturnType<typeof import("@bod/classbook").buildJournalDay>["pages"][number] & {
  extra?: ExtraPublicRead;
};

export function useTeacherDay(showDay: boolean) {
  const link = useModuleLink();
  const { classbook, timetable } = useOverviewApis();
  const user = useAuthUser();
  const can = usePermissions();
  const { day, now } = useSchoolDay();
  const from = `${day.slice(0, 7)}-01`;
  const to = addDays(day, 8);
  const timetableEnabled = showDay && !!timetable && can("timetable.read");
  const journalEnabled = !!classbook && can("classbook.read");
  const teacher = personIdFor(user) ?? "";
  const { planned, extras, sources } = useDaySchedule(day, timetableEnabled, { teacher });
  const lessons = useQuery({
    ...(classbook?.classbookQueries.lessons({ from, to }) ?? {
      queryKey: ["overview", "no-journal"],
    }),
    enabled: journalEnabled,
  });
  const references = useReferenceNames(["subjects", "teaching_groups", "rooms"]);
  const entries = (journalEnabled ? (lessons.data ?? []) : []).filter(
    (entry) => entry.actual_teacher_id === teacher,
  );
  const recorded = new Set(entries.map((entry) => entry.extra_lesson_id));
  const pending = extras.filter((extra) => !recorded.has(extra.id));
  const byId = new Map(extras.map((extra) => [extra.id, extra]));
  const names = timetable?.scheduleNames(planned, references) ?? references;
  const week = useWeek(day, teachingDay([...planned, ...pending, ...entries], day, now), teacher);
  const scheduleDay = week.selected;
  const plannedByDay = bySchoolDay(planned);
  const writtenByDay = bySchoolDay(entries);
  const pendingByDay = bySchoolDay(pending);
  const journals = week.dates.map((date) => {
    const regular = plannedByDay.get(date) ?? [];
    const journal = journalEnabled
      ? classbook?.buildJournalDay(writtenByDay.get(date) ?? [], regular, date)
      : undefined;
    const pages: TeacherPage[] =
      journal?.pages.map((page) => ({
        ...page,
        extra: page.entry?.extra_lesson_id ? byId.get(page.entry.extra_lesson_id) : undefined,
      })) ??
      regular.map((lesson) => ({
        key: `${lesson.timetable_entry_id}:${lesson.scheduled_date}`,
        starts: lesson.starts_at,
        lesson,
      }));
    const total = pages.length;
    for (const extra of pendingByDay.get(date) ?? []) {
      pages.push({ key: `extra:${extra.id}`, starts: extra.starts_at, extra });
    }
    pages.sort((a, b) => Date.parse(a.starts) - Date.parse(b.starts));
    return { pages, total, completed: journal?.completed ?? 0 };
  });
  const journal = journals[week.dates.indexOf(scheduleDay)];
  const pages = journal?.pages ?? [];
  const records = entries.filter((entry) => schoolDay(entry.starts_at) <= day);
  return {
    ...dayContent(pages, { ...sources, journal: journalEnabled ? lessons : undefined }),
    day,
    now,
    can,
    timetableEnabled,
    timetableHref: link(
      "timetable",
      `den=${scheduleDay}` +
        (teacher && (can("timetable.edit") || can("timetable.substitute"))
          ? `&scheduleFor=${encodeURIComponent(`teacher:${teacher}`)}`
          : ""),
    ),
    schedule: planned,
    journalEnabled,
    lessons,
    names,
    total: journal?.total ?? 0,
    completed: journal?.completed ?? 0,
    scheduleDay,
    week: {
      ...week,
      counts: journals.map((item) => item.pages.length),
    },
    scheduleTitle: teachingDayTitle(scheduleDay, day),
    entriesById: new Map(entries.map((entry) => [entry.id, entry])),
    records,
  };
}
