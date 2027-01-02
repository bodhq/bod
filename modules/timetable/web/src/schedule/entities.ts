import type { ExtraPublicRead, ScheduleLesson, TemplateEntry } from "@bod/api-client/types.gen";
import type { BoardLesson } from "./board-lesson";

import { i18n, schoolDay, textMatcher, timeLabel, useQueryValue } from "@bod/core";
import { useEffect, useMemo, useState } from "react";
export type EntityKind = "class" | "group" | "teacher" | "room";
export type ScheduleEntity = { id: string; kind: EntityKind; name: string; label: string };

export function commonClassLabel(lessons: ScheduleLesson[]) {
  const classes = new Map(
    lessons.flatMap((lesson) => (lesson.classes ?? []).map((row) => [row.id, row.name] as const)),
  );
  if (classes.size) return classes.size === 1 ? classes.values().next().value : undefined;

  // osobni rozvrh bez seznamu trid muze obsahovat jen nazvy skupin
  const names = new Set(lessons.map((lesson) => lesson.group_name));
  if (names.size < 2) return;
  const name = [...names].find((label) => !label.includes(" / "));
  if (name && [...names].every((label) => label === name || label.startsWith(`${name} / `)))
    return name;
}

export function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function entities(
  lessons: ScheduleLesson[],
  locale: string,
  extras: ExtraPublicRead[],
  template: TemplateEntry[] = [],
) {
  const byId = new Map<string, ScheduleEntity>();
  const add = (kind: EntityKind, key: string, name: string) => {
    const id = `${kind}:${key}`;
    if (byId.has(id)) return;
    const label = i18n.t(
      kind === "class"
        ? "timetable:copy.classScope"
        : kind === "group"
          ? "timetable:copy.groupScope"
          : kind === "teacher"
            ? "timetable:copy.teacher"
            : "timetable:copy.room2",
      { value0: name },
    );
    byId.set(id, { kind, id, name, label });
  };
  for (const lesson of [...lessons, ...extras]) {
    if ("classes" in lesson) {
      for (const row of lesson.classes ?? []) add("class", row.id, row.name);
    }
  }
  for (const lesson of [...lessons, ...template, ...extras]) {
    if (
      !("group_source_class_id" in lesson) ||
      !lesson.group_source_class_id ||
      !byId.has(`class:${lesson.group_source_class_id}`)
    )
      add("group", lesson.group_id, lesson.group_name);
    add("teacher", lesson.teacher_id, lesson.teacher_name);
    if (lesson.room_id)
      add(
        "room",
        lesson.room_id,
        ("room_code" in lesson ? lesson.room_code : null) ??
          lesson.room_name ??
          i18n.t("timetable:copy.room"),
      );
  }
  const order = ["class", "group", "teacher", "room"];
  const compare = new Intl.Collator(locale, { numeric: true });
  return [...byId.values()].sort(
    (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || compare.compare(a.name, b.name),
  );
}

export function belongs(lesson: BoardLesson, scope: string) {
  return (
    !scope ||
    scope === `group:${lesson.group_id}` ||
    scope === `teacher:${lesson.teacher_id}` ||
    scope === `room:${lesson.room_id}` ||
    ("classes" in lesson && !!lesson.classes?.some((row) => scope === `class:${row.id}`))
  );
}

function stored(key: string) {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(ids)) return ids.filter((id): id is string => typeof id === "string");
  } catch {}
  return [];
}

function useList(key: string) {
  const [items, set] = useState(() => stored(key));
  const update = (values: string[]) => {
    set(values);
    try {
      localStorage.setItem(key, JSON.stringify(values));
    } catch {}
  };
  return [items, update] as const;
}

export function useScheduleEntities(
  lessons: ScheduleLesson[],
  overview: boolean,
  owner: string,
  locale: string,
  extras: ExtraPublicRead[],
  preferredTeacher?: string,
  template?: TemplateEntry[],
) {
  const [saved, save] = useList(`bod:schedule:saved:${owner}`);
  const [recent, remember] = useList(`bod:schedule:recent:${owner}`);
  const [requested, setRequested] = useQueryValue("scheduleFor");
  const [last, setLast] = useState<{ request: string; item: ScheduleEntity }>();
  const previous = last?.request === requested ? last.item : undefined;
  const options = useMemo(
    () => (overview ? entities(lessons, locale, extras, template) : []),
    [lessons, overview, locale, extras, template],
  );
  const selected = overview
    ? (options.find((item) => item.id === (requested || previous?.id)) ??
      previous ??
      (requested
        ? undefined
        : (options.find((item) => item.id === `teacher:${preferredTeacher}`) ?? options[0])))
    : undefined;
  useEffect(() => {
    if (selected && previous !== selected) setLast({ request: requested, item: selected });
  }, [previous, requested, selected]);
  const unavailable = overview && !!requested && !selected;
  const scope = selected?.id ?? "";
  const visible = useMemo(
    () => (unavailable ? [] : scope ? lessons.filter((lesson) => belongs(lesson, scope)) : lessons),
    [scope, lessons, unavailable],
  );
  return {
    selected,
    unavailable,
    scope,
    options,
    visible,
    saved,
    recent,
    toggle: (id: string) =>
      save(saved.includes(id) ? saved.filter((key) => key !== id) : [id, ...saved]),
    choose: (item: ScheduleEntity) => {
      setRequested(item.id, {}, { replace: true });
      remember([item.id, ...recent.filter((id) => id !== item.id)].slice(0, 5));
    },
  };
}

export type ScopeModel = ReturnType<typeof useScheduleEntities>;

export function indexSchedule(lessons: BoardLesson[], locale: string) {
  const rows = new Map<string, BoardLesson[]>(),
    dates = new Set<string>();
  const compare = new Intl.Collator(locale, { numeric: true });
  for (const lesson of lessons) {
    const day = schoolDay(lesson.starts_at);
    dates.add(day);
    const id = `${day}:${timeLabel(lesson.starts_at)}:${timeLabel(lesson.ends_at)}`;
    const cell = rows.get(id) ?? [];
    cell.push(lesson);
    rows.set(id, cell);
  }
  for (const values of rows.values())
    if (values.length > 1) values.sort((a, b) => compare.compare(a.group_name, b.group_name));
  return { rows, dates };
}

export function lessonChanges(lesson: ScheduleLesson) {
  return {
    teacher: lesson.teacher_id !== lesson.original_teacher_id,
    room: lesson.room_id !== lesson.original_room_id,
    time:
      Date.parse(lesson.starts_at) !== Date.parse(lesson.original_starts_at) ||
      Date.parse(lesson.ends_at) !== Date.parse(lesson.original_ends_at),
  };
}

export function lessonMatcher(search: string, changes = false) {
  const matches = textMatcher(search, "words");
  return (lesson: BoardLesson) =>
    (!changes || "id" in lesson || !!lesson.change_type || !!lesson.unresolved_reasons.length) &&
    (!search ||
      matches(
        lesson.subject_name,
        "subject_code" in lesson ? lesson.subject_code : "",
        lesson.group_name,
        "room_code" in lesson ? lesson.room_code : "",
        lesson.room_name,
        lesson.teacher_name,
        ...("classes" in lesson ? (lesson.classes ?? []) : []).map((row) => row.name),
      ));
}
