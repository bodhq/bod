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

export function matchesScheduledLesson(entry: ClassbookEntriesRead, lesson: ScheduleLesson) {
  if (entry.extra_lesson_id) return false;
  if (lesson.lesson_occurrence_id && entry.lesson_occurrence_id)
    return entry.lesson_occurrence_id === lesson.lesson_occurrence_id;
  return (
    Date.parse(entry.starts_at) === Date.parse(lesson.starts_at) &&
    Date.parse(entry.ends_at) === Date.parse(lesson.ends_at) &&
    entry.group_id === lesson.group_id &&
    entry.subject_id === lesson.subject_id &&
    entry.actual_teacher_id === lesson.teacher_id
  );
}

function journalPages(written: ClassbookEntriesRead[], planned: ScheduleLesson[]) {
  // po zapisu jeste nemusi mit hodina v rozvrhu identifikator vyskytu
  const recorded = written.map((entry) => ({ key: entry.id, starts: entry.starts_at, entry }));
  const occurrences = new Set<string>();
  const slots = new Set<string>();
  const unlinked = new Set<string>();
  for (const page of recorded) {
    if (page.entry.extra_lesson_id) continue;
    const slot = periodIdentity(page);
    slots.add(slot);
    if (page.entry.lesson_occurrence_id) occurrences.add(page.entry.lesson_occurrence_id);
    else unlinked.add(slot);
  }
  const pending = planned.filter((lesson) => {
    const slot = periodIdentity({ starts: lesson.starts_at, lesson });
    return lesson.lesson_occurrence_id
      ? !occurrences.has(lesson.lesson_occurrence_id) && !unlinked.has(slot)
      : !slots.has(slot);
  });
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
  const occurrence = page.entry?.lesson_occurrence_id ?? page.lesson?.lesson_occurrence_id;
  return page.entry?.id ?? (occurrence ? `occurrence:${occurrence}` : periodIdentity(page));
}

function periodIdentity(page: Omit<JournalPage, "key">) {
  return `${slotIdentity(page)}:${Date.parse(page.entry?.ends_at ?? page.lesson?.ends_at ?? "")}`;
}

function slotIdentity(page: Omit<JournalPage, "key">) {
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
  const occurrence = page.entry?.lesson_occurrence_id ?? page.lesson?.lesson_occurrence_id;
  return [
    occurrence ? `occurrence:${occurrence}` : undefined,
    page.entry?.extra_lesson_id ? undefined : periodIdentity(page),
    page.entry?.extra_lesson_id ? undefined : slotIdentity(page),
    page.key,
    page.entry?.id,
    page.lesson?.timetable_entry_id,
  ].includes(selected);
}

export function journalHref(page: JournalPage, day: string) {
  return `/app/classbook?den=${encodeURIComponent(day)}&hodina=${encodeURIComponent(page.entry?.id ?? page.lesson?.timetable_entry_id ?? page.key)}`;
}
