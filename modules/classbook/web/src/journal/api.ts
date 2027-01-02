import type { ClassbookEntriesRead, ScheduleLesson } from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";

import {
  createLessonApiV1ClassbookLessonsPost,
  deleteLessonApiV1ClassbookLessonsEntryIdDelete,
  myLessonsApiV1ClassbookMyLessonsGet,
  patchClassbookEntriesApiV1ClassbookClassbookEntriesIdPatch,
  patchLessonApiV1ClassbookLessonsEntryIdPatch,
  readLessonApiV1ClassbookLessonsEntryIdGet,
  signApiV1ClassbookClassbookEntriesEntryIdSignPost,
} from "@bod/api-client/sdk.gen";
import { zClassbookEntriesCreate } from "@bod/api-client/zod.gen";
import { apiClient, apiData, apiVoid, collectPages, i18n } from "@bod/core";
import { materializeLesson } from "@bod/timetable";

export async function getMyLessons(signal?: AbortSignal, period?: { from: string; to: string }) {
  return collectPages(
    async (offset, limit) =>
      apiData(
        await myLessonsApiV1ClassbookMyLessonsGet({
          client: apiClient,
          signal,
          query: {
            offset,
            limit,
            ...(period ? { date_from: period.from, date_to: period.to } : {}),
          },
        }),
      ),
    signal,
  );
}

function verifyLessonId(actual: string | null | undefined, expected: string) {
  if (!actual || actual !== expected)
    throw new Error(i18n.t("classbook:copy.couldNotIdentifyTheLesson"));
}

export async function getLessonDetail(id: string, signal?: AbortSignal) {
  const detail = apiData(
    await readLessonApiV1ClassbookLessonsEntryIdGet({
      client: apiClient,
      signal,
      path: { entry_id: id },
    }),
  );
  verifyLessonId(detail.lesson?.id, id);
  return detail;
}

export async function createLesson(body: Row) {
  return apiData(
    await createLessonApiV1ClassbookLessonsPost({
      client: apiClient,
      body: zClassbookEntriesCreate.parse(body),
    }),
  );
}

export async function recordScheduledLesson(lesson: ScheduleLesson, topic: string, note: string) {
  const occurrence = await materializeLesson(lesson.timetable_entry_id, lesson.scheduled_date);
  if (lesson.lesson_occurrence_id != null)
    verifyLessonId(occurrence.id, lesson.lesson_occurrence_id);
  const created = await createLesson({
    lesson_occurrence_id: occurrence.id,
    group_id: lesson.group_id,
    subject_id: lesson.subject_id,
    actual_teacher_id: lesson.teacher_id,
    actual_room_id: lesson.room_id,
    starts_at: lesson.starts_at,
    ends_at: lesson.ends_at,
    topic: topic || null,
    note: note || null,
  });
  verifyLessonId(created.lesson_occurrence_id, occurrence.id);
  return created;
}

export async function updateLesson(entry: ClassbookEntriesRead, body: Row, managed = false) {
  const patch = {
    topic: String(body.topic ?? "") || null,
    note: String(body.note ?? "") || null,
    expected_updated_at: entry.updated_at,
    correction_reason: String(body.correction_reason ?? "").trim() || null,
  };
  const options = { client: apiClient, body: patch };
  const saved = apiData(
    managed
      ? await patchClassbookEntriesApiV1ClassbookClassbookEntriesIdPatch({
          ...options,
          path: { id: entry.id },
        })
      : await patchLessonApiV1ClassbookLessonsEntryIdPatch({
          ...options,
          path: { entry_id: entry.id },
        }),
  );
  verifyLessonId(saved.id, entry.id);
  return saved;
}

export async function signLesson(id: string) {
  const signed = apiData(
    await signApiV1ClassbookClassbookEntriesEntryIdSignPost({
      client: apiClient,
      path: { entry_id: id },
    }),
  );
  verifyLessonId(signed.id, id);
  return signed;
}

export async function deleteEmptyLesson(id: string) {
  apiVoid(
    await deleteLessonApiV1ClassbookLessonsEntryIdDelete({
      client: apiClient,
      path: { entry_id: id },
    }),
  );
}
