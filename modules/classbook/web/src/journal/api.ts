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
import { apiClient, apiData, apiVoid, collectPages } from "@bod/core";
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

export async function getLessonDetail(id: string, signal?: AbortSignal) {
  return apiData(
    await readLessonApiV1ClassbookLessonsEntryIdGet({
      client: apiClient,
      signal,
      path: { entry_id: id },
    }),
  );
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
  return createLesson({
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
}

export async function updateLesson(entry: ClassbookEntriesRead, body: Row, managed = false) {
  const patch = {
    topic: String(body.topic ?? "") || null,
    note: String(body.note ?? "") || null,
    expected_updated_at: entry.updated_at,
    correction_reason: String(body.correction_reason ?? "").trim() || null,
  };
  if (managed)
    return apiData(
      await patchClassbookEntriesApiV1ClassbookClassbookEntriesIdPatch({
        client: apiClient,
        path: { id: entry.id },
        body: patch,
      }),
    );
  return apiData(
    await patchLessonApiV1ClassbookLessonsEntryIdPatch({
      client: apiClient,
      path: { entry_id: entry.id },
      body: patch,
    }),
  );
}

export async function signLesson(id: string) {
  return apiData(
    await signApiV1ClassbookClassbookEntriesEntryIdSignPost({
      client: apiClient,
      path: { entry_id: id },
    }),
  );
}

export async function deleteEmptyLesson(id: string) {
  apiVoid(
    await deleteLessonApiV1ClassbookLessonsEntryIdDelete({
      client: apiClient,
      path: { entry_id: id },
    }),
  );
}
