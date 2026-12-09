import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";
import type { ScheduleBellSchedule } from "../api";

import {
  addDays,
  timeLabel as lessonTime,
  schoolDay as localDay,
  i18n as moduleI18n,
  Select,
  today,
  useTranslation as useModuleTranslation,
} from "@bod/core";
import { useState } from "react";

import { ScheduleExports } from "../../exports/components/ScheduleExports";
import { classGroupLabel } from "../../grid/names";
import { schedulePeriods } from "../../grid/schedule-periods";
import { TimetableGrid } from "../../grid/TimetableGrid";
import { TimetableLesson } from "../../grid/TimetableLesson";

export function ScheduleBoard({
  start,
  pending = false,
  day,
  onDayChange,
  lessons,
  renderLesson,
  overview = false,
  bellSchedules,
  preferredTeacher,
  toolbar,
}: {
  start: string;
  pending?: boolean;
  day: string;
  onDayChange: (day: string) => void;
  lessons: ScheduleLesson[];
  renderLesson: (lesson: ScheduleLesson, groupLabel?: string) => ReactNode;
  overview?: boolean;
  bellSchedules: ScheduleBellSchedule[];
  preferredTeacher?: string;
  toolbar?: ReactNode;
}) {
  useModuleTranslation("timetable");
  const [scope, setScope] = useState("");
  const classes = new Map(
    lessons.flatMap((lesson) => (lesson.classes ?? []).map((row) => [row.id, row.name] as const)),
  );
  const groups = [
    ...new Map(lessons.map((lesson) => [lesson.group_id, lesson.group_name])).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], moduleI18n.resolvedLanguage, { numeric: true }));
  const teachers = [
    ...new Map(lessons.map((lesson) => [lesson.teacher_id, lesson.teacher_name])).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], moduleI18n.resolvedLanguage));
  const options = [
    ...[...classes]
      .sort((a, b) => a[1].localeCompare(b[1], moduleI18n.resolvedLanguage, { numeric: true }))
      .map(([id, name]) => ({
        value: `class:${id}`,
        label: moduleI18n.t("timetable:copy.classScope", { value0: name }),
      })),
    ...groups
      .filter(
        ([id]) =>
          !lessons.some(
            (lesson) =>
              lesson.group_id === id &&
              lesson.group_source_class_id &&
              classes.has(lesson.group_source_class_id),
          ),
      )
      .map(([id, name]) => ({
        value: `group:${id}`,
        label: moduleI18n.t("timetable:copy.groupScope", { value0: name }),
      })),
    ...teachers.map(([id, name]) => ({
      value: `teacher:${id}`,
      label: moduleI18n.t("timetable:copy.teacher", { value0: name }),
    })),
    ...[
      ...new Map(
        lessons
          .filter((lesson) => lesson.room_id)
          .map((lesson) => [
            lesson.room_id,
            lesson.room_code ?? lesson.room_name ?? moduleI18n.t("timetable:copy.room"),
          ]),
      ).entries(),
    ]
      .sort((a, b) => a[1].localeCompare(b[1], moduleI18n.resolvedLanguage, { numeric: true }))
      .map(([id, name]) => ({
        value: `room:${id}`,
        label: moduleI18n.t("timetable:copy.room2", { value0: name }),
      })),
  ];
  const selectedScope = options.some((option) => option.value === scope)
    ? scope
    : (options.find((option) => option.value === `teacher:${preferredTeacher}`)?.value ??
      options[0]?.value);
  const visible = overview
    ? lessons.filter(
        (lesson) =>
          lesson.classes?.some((row) => selectedScope === `class:${row.id}`) ||
          selectedScope === `group:${lesson.group_id}` ||
          selectedScope === `teacher:${lesson.teacher_id}` ||
          selectedScope === `room:${lesson.room_id}`,
      )
    : lessons;
  const days = Array.from(
    {
      length: visible.some((lesson) =>
        [addDays(start, 5), addDays(start, 6)].includes(localDay(lesson.starts_at)),
      )
        ? 7
        : 5,
    },
    (_, index) => addDays(start, index),
  );
  const columns = schedulePeriods(visible, bellSchedules);
  const dayTitle = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString(moduleI18n.resolvedLanguage, {
      timeZone: "Europe/Prague",
      weekday: "short",
      day: "numeric",
      month: "numeric",
    });
  const render = (lesson: ScheduleLesson) => (
    <div key={`${lesson.timetable_entry_id}:${lesson.scheduled_date}`}>
      {renderLesson(
        lesson,
        classGroupLabel(
          lesson.group_name,
          selectedScope?.startsWith("class:") ? classes.get(selectedScope.slice(6)) : undefined,
        ),
      )}
    </div>
  );
  return (
    <TimetableGrid
      pending={pending}
      selectedDay={day}
      onDayChange={onDayChange}
      toolbar={
        <>
          {toolbar}
          <ScheduleExports
            lessons={visible}
            pending={pending}
            title={moduleI18n.t("timetable:copy.label3", {
              value0: dayTitle(start),
              value1: dayTitle(addDays(start, 6)),
              value2: overview
                ? `: ${options.find((option) => option.value === selectedScope)?.label ?? ""}`
                : "",
            })}
          />
          {overview && options.length > 0 ? (
            <Select
              searchable
              aria-label={moduleI18n.t("timetable:copy.whoseTimetableToDisplay")}
              value={selectedScope ?? ""}
              onValueChange={(value) => setScope(value)}
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          ) : undefined}
        </>
      }
      label={moduleI18n.t("timetable:copy.weeklyTimetable")}
      days={days.map((day) => ({
        id: day,
        label: new Date(`${day}T12:00:00Z`).toLocaleDateString(moduleI18n.resolvedLanguage, {
          weekday: "long",
          timeZone: "Europe/Prague",
        }),
        detail: dayTitle(day).replace(/^\S+\s*/, ""),
        current: day === today(),
      }))}
      periods={columns}
      renderCell={(day, period) => {
        if (pending) return <TimetableLesson title="" pending />;
        const cell = visible
          .filter(
            (lesson) =>
              localDay(lesson.starts_at) === day.id &&
              lessonTime(lesson.starts_at) === period.start &&
              lessonTime(lesson.ends_at) === period.end,
          )
          .sort((a, b) =>
            a.group_name.localeCompare(b.group_name, moduleI18n.resolvedLanguage, {
              numeric: true,
            }),
          );
        return cell.length ? <div className="timetable-cell-stack">{cell.map(render)}</div> : null;
      }}
    />
  );
}
