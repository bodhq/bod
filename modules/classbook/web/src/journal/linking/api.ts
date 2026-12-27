import type { ClassbookEntriesRead, ExtraPublicRead, ScheduleLesson } from "@bod/api-client";

import { publicExtraLessonsApiV1TimetableExtraLessonsGet } from "@bod/api-client/sdk.gen";
import { addDays, apiClient, apiData, schoolDay } from "@bod/core";
import { getSchedule, materializeLesson } from "@bod/timetable";

import { useClassbookCommand } from "../../workspace/hooks/useClassbookCommand";

export type LinkCandidate = {
  id: string;
  kind: "scheduled" | "extra";
  subject: string;
  group: string;
  teacher: string;
  room: string | null;
  starts: string;
  ends: string;
  occurrence?: string;
  entry?: string;
  date?: string;
};

export async function getLinkCandidates(
  entry: ClassbookEntriesRead,
  signal?: AbortSignal,
): Promise<LinkCandidate[]> {
  const from = schoolDay(entry.starts_at),
    to = addDays(from, 1);
  const [regular, extra] = await Promise.all([
    getSchedule(from, to, undefined, signal),
    publicExtraLessonsApiV1TimetableExtraLessonsGet({
      client: apiClient,
      signal,
      query: { date_from: from, date_to: to },
    }).then(apiData),
  ]);
  const matches = (lesson: ScheduleLesson | ExtraPublicRead) =>
    lesson.group_id === entry.group_id &&
    lesson.subject_id === entry.subject_id &&
    lesson.teacher_id === entry.actual_teacher_id &&
    lesson.room_id === entry.actual_room_id &&
    Date.parse(lesson.starts_at) === Date.parse(entry.starts_at) &&
    Date.parse(lesson.ends_at) === Date.parse(entry.ends_at);
  return [
    ...regular
      .filter((row) => row.change_type !== "cancelled" && matches(row))
      .map((row) => ({
        id: `scheduled:${row.timetable_entry_id}:${row.scheduled_date}`,
        kind: "scheduled" as const,
        subject: row.subject_name,
        group: row.group_name,
        teacher: row.teacher_name,
        room: row.room_code ?? row.room_name,
        starts: row.starts_at,
        ends: row.ends_at,
        occurrence: row.lesson_occurrence_id ?? undefined,
        entry: row.timetable_entry_id,
        date: row.scheduled_date,
      })),
    ...extra
      .filter(
        (row) =>
          row.status === "published" && Date.parse(row.starts_at) <= Date.now() && matches(row),
      )
      .map((row) => ({
        id: row.id,
        kind: "extra" as const,
        subject: row.subject_name,
        group: row.group_name,
        teacher: row.teacher_name,
        room: row.room_name,
        starts: row.starts_at,
        ends: row.ends_at,
      })),
  ];
}

export function useLinkLesson() {
  const command = useClassbookCommand();
  return async (entry: ClassbookEntriesRead, target: LinkCandidate, reason: string) => {
    const body = { expected_updated_at: entry.updated_at, correction_reason: reason.trim() };
    if (target.kind === "extra")
      return command({
        path: `/api/v1/classbook/lessons/${entry.id}/link-extra-lesson`,
        body: { ...body, extra_lesson_id: target.id },
      }) as Promise<ClassbookEntriesRead>;
    const occurrence =
      target.occurrence ?? (await materializeLesson(target.entry ?? "", target.date ?? "")).id;
    return command({
      path: `/api/v1/classbook/lessons/${entry.id}/link-occurrence`,
      body: { ...body, lesson_occurrence_id: occurrence },
    }) as Promise<ClassbookEntriesRead>;
  };
}
