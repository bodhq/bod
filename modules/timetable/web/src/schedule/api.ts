import {
  lunchIntervalsApiV1TimetableLunchIntervalsGet,
  materializeApiV1TimetableMaterializePost,
  scheduleApiV1TimetableScheduleGet,
  scheduleBellScheduleApiV1TimetableScheduleBellScheduleGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, assertCommandSession, i18n, useAuthStore } from "@bod/core";

export async function getSchedule(
  from: string,
  to: string,
  studentId?: string,
  signal?: AbortSignal,
  includeCancelled = false,
) {
  return apiData(
    await scheduleApiV1TimetableScheduleGet({
      client: apiClient,
      signal,
      query: {
        date_from: from,
        date_to: to,
        ...(studentId ? { student_id: studentId } : {}),
        ...(includeCancelled ? { include_cancelled: true } : {}),
      },
    }),
  );
}

export async function materializeLesson(entryId: string, day: string) {
  const session = useAuthStore.getState().sessionVersion;
  const occurrence = apiData(
    await materializeApiV1TimetableMaterializePost({
      client: apiClient,
      body: { timetable_entry_id: entryId, scheduled_date: day },
    }),
  );
  assertCommandSession(session);
  if (
    !occurrence.id ||
    occurrence.timetable_entry_id !== entryId ||
    occurrence.scheduled_date !== day
  )
    throw new Error(i18n.t("timetable:commands.changed"));
  return occurrence;
}

export type { ScheduleBellSchedule } from "@bod/api-client/types.gen";

export async function getScheduleBellSchedule(from: string, to: string, signal?: AbortSignal) {
  return apiData(
    await scheduleBellScheduleApiV1TimetableScheduleBellScheduleGet({
      client: apiClient,
      query: { date_from: from, date_to: to },
      signal,
    }),
  );
}

export async function getLunchIntervals(
  from: string,
  to: string,
  studentId: string,
  signal?: AbortSignal,
) {
  return apiData(
    await lunchIntervalsApiV1TimetableLunchIntervalsGet({
      client: apiClient,
      query: { date_from: from, date_to: to, ...(studentId ? { student_id: studentId } : {}) },
      signal,
    }),
  );
}
