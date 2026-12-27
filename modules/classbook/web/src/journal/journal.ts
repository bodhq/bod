import type { ClassbookEntriesRead, ScheduleLesson } from "@bod/api-client/types.gen";

import { addDays, schoolDay } from "@bod/core";

export interface JournalPage {
  key: string;
  starts: string;
  entry?: ClassbookEntriesRead;
  lesson?: ScheduleLesson;
}

export function buildJournalDay(
  entries: ClassbookEntriesRead[],
  planned: ScheduleLesson[],
  day: string,
  group = "",
) {
  const matches = (item: { starts_at: string; group_id: string }) =>
    schoolDay(item.starts_at) === day && (!group || item.group_id === group);
  return journalPages(entries.filter(matches), planned.filter(matches));
}

function journalPages(written: ClassbookEntriesRead[], planned: ScheduleLesson[]) {
  // po zapisu jeste nemusi mit hodina v rozvrhu identifikator vyskytu
  const recorded = written.map((entry) => ({ key: entry.id, starts: entry.starts_at, entry }));
  const occurrences = new Set(written.map((entry) => entry.lesson_occurrence_id));
  const identities = new Set(
    recorded.filter(({ entry }) => !entry.extra_lesson_id).map(journalIdentity),
  );
  const pending = planned.filter(
    (lesson) =>
      !(lesson.lesson_occurrence_id && occurrences.has(lesson.lesson_occurrence_id)) &&
      !identities.has(journalIdentity({ starts: lesson.starts_at, lesson })),
  );
  const pages: JournalPage[] = [
    ...recorded,
    ...pending.map((lesson) => ({
      key: `${lesson.timetable_entry_id}:${lesson.scheduled_date}`,
      starts: lesson.starts_at,
      lesson,
    })),
  ].sort((a, b) => Date.parse(a.starts) - Date.parse(b.starts));
  return { pages, completed: written.filter((entry) => entry.status === "signed").length };
}

export function journalIdentity(page: Omit<JournalPage, "key">) {
  return [
    Date.parse(page.starts),
    page.entry?.group_id ?? page.lesson?.group_id,
    page.entry?.subject_id ?? page.lesson?.subject_id,
    page.entry?.actual_teacher_id ?? page.lesson?.teacher_id,
  ].join(":");
}

export function chooseJournalPage(pages: JournalPage[], selected = "", now = Date.now()) {
  const explicit = pages.find((page) => matchesJournalSelection(page, selected));
  return (
    explicit ??
    pages.find((page) => {
      const end = page.entry?.ends_at ?? page.lesson?.ends_at;
      return (
        page.entry?.status !== "signed" &&
        Date.parse(page.starts) <= now &&
        !!end &&
        Date.parse(end) > now
      );
    }) ??
    pages.find((page) => page.entry?.status !== "signed") ??
    pages[0]
  );
}

export function nextUnfinishedLesson(
  entries: ClassbookEntriesRead[],
  lessons: ScheduleLesson[],
  week: string,
  chosen: JournalPage | undefined,
  now = Date.now(),
) {
  const end = addDays(week, 7);
  const withinWeek = (item: { starts_at: string }) => {
    const day = schoolDay(item.starts_at);
    return day >= week && day < end;
  };
  const { pages } = journalPages(entries.filter(withinWeek), lessons.filter(withinWeek));
  const current = pages.findIndex((item) => item.key === chosen?.key);
  return [...pages.slice(current + 1), ...pages.slice(0, Math.max(current, 0))].find(
    (item) =>
      item.entry?.status !== "signed" &&
      item.lesson?.change_type !== "cancelled" &&
      Date.parse(item.starts) <= now,
  );
}

export function matchesJournalSelection(page: JournalPage, selected: string) {
  return [
    journalIdentity(page),
    page.key,
    page.entry?.id,
    page.lesson?.timetable_entry_id,
  ].includes(selected);
}

export function journalHref(page: JournalPage, day: string) {
  return `/app/classbook?den=${encodeURIComponent(day)}&hodina=${encodeURIComponent(page.entry?.id ?? page.lesson?.timetable_entry_id ?? page.key)}`;
}
