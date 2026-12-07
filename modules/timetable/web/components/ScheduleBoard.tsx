import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";
import type { ScheduleBellSchedule } from "../api";

import {
  addDays,
  Button,
  Dialog,
  timeLabel as lessonTime,
  schoolDay as localDay,
  Select,
  today,
} from "@bod/core";
import { useState } from "react";

import { TimetableGrid } from "./TimetableGrid";
import { TimetableLesson } from "./TimetableLesson";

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
  renderLesson: (lesson: ScheduleLesson) => ReactNode;
  overview?: boolean;
  bellSchedules: ScheduleBellSchedule[];
  preferredTeacher?: string;
  toolbar?: ReactNode;
}) {
  const [scope, setScope] = useState("");
  const [multiple, setMultiple] = useState<ScheduleLesson[] | null>(null);
  const groups = [
    ...new Map(lessons.map((lesson) => [lesson.group_id, lesson.group_name])).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], "cs", { numeric: true }));
  const teachers = [
    ...new Map(lessons.map((lesson) => [lesson.teacher_id, lesson.teacher_name])).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], "cs"));
  const options = [
    ...groups.map(([id, name]) => ({ value: `group:${id}`, label: `Třída / skupina: ${name}` })),
    ...teachers.map(([id, name]) => ({ value: `teacher:${id}`, label: `Vyučující: ${name}` })),
    ...[
      ...new Map(
        lessons
          .filter((lesson) => lesson.room_id)
          .map((lesson) => [lesson.room_id, lesson.room_code ?? lesson.room_name ?? "Učebna"]),
      ).entries(),
    ]
      .sort((a, b) => a[1].localeCompare(b[1], "cs", { numeric: true }))
      .map(([id, name]) => ({ value: `room:${id}`, label: `Učebna: ${name}` })),
  ];
  const selectedScope = options.some((option) => option.value === scope)
    ? scope
    : (options.find((option) => option.value === `teacher:${preferredTeacher}`)?.value ??
      options[0]?.value);
  const visible = overview
    ? lessons.filter(
        (lesson) =>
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
  const columns = [
    ...new Map(
      bellSchedules
        .flatMap((schedule) => schedule.time_slots)
        .map((slot) => [`${slot.position}:${slot.start_time}:${slot.end_time}`, slot]),
    ).values(),
  ].sort((a, b) => a.position - b.position || a.start_time.localeCompare(b.start_time));
  const dayTitle = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString("cs-CZ", {
      timeZone: "Europe/Prague",
      weekday: "short",
      day: "numeric",
      month: "numeric",
    });
  const render = (lesson: ScheduleLesson) => (
    <div key={`${lesson.timetable_entry_id}:${lesson.scheduled_date}`}>{renderLesson(lesson)}</div>
  );
  return (
    <>
      <TimetableGrid
        pending={pending}
        selectedDay={day}
        onDayChange={onDayChange}
        toolbar={
          <>
            {toolbar}
            {overview && options.length > 0 ? (
              <Select
                aria-label="Čí rozvrh zobrazit"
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
        label="Týdenní rozvrh"
        days={days.map((day) => ({
          id: day,
          label: new Date(`${day}T12:00:00Z`).toLocaleDateString("cs-CZ", {
            weekday: "long",
            timeZone: "Europe/Prague",
          }),
          detail: dayTitle(day).replace(/^\S+\s*/, ""),
          current: day === today(),
        }))}
        periods={columns.map((slot) => ({
          id: `${slot.position}:${slot.start_time}:${slot.end_time}`,
          position: slot.position,
          start: slot.start_time.slice(0, 5),
          end: slot.end_time.slice(0, 5),
        }))}
        renderCell={(day, period) => {
          if (pending) return <TimetableLesson title="" pending />;
          const cell = visible.filter(
            (lesson) =>
              localDay(lesson.starts_at) === day.id &&
              lessonTime(lesson.starts_at) === period.start &&
              lessonTime(lesson.ends_at) === period.end,
          );
          if (cell.length > 1)
            return (
              <Button
                variant="secondary"
                className="timetable-multiple"
                onClick={() => setMultiple(cell)}
              >
                {cell.length} souběžných hodin
              </Button>
            );
          return cell.length ? (
            <div className="timetable-cell-stack">{cell.map(render)}</div>
          ) : null;
        }}
      />
      <Dialog
        open={!!multiple}
        onClose={() => setMultiple(null)}
        title="Souběžné hodiny"
        showCancel
      >
        <div className="timetable-multiple-list">{multiple?.map(render)}</div>
      </Dialog>
    </>
  );
}
