import type { AttendanceResolutionBatch, MarkAttendanceBatch } from "@bod/api-client/types.gen";

import {
  attendanceReviewApiV1ClassbookAttendanceReviewGet,
  markBatchApiV1ClassbookLessonsEntryIdAttendancePut,
  myAttendanceApiV1ClassbookMyAttendanceGet,
  resolveAttendanceApiV1ClassbookAttendanceResolutionPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages } from "@bod/core";

export async function getMyAttendance(
  studentId?: string,
  signal?: AbortSignal,
  period?: { from: string; to: string },
) {
  return collectPages(
    async (offset, limit) =>
      apiData(
        await myAttendanceApiV1ClassbookMyAttendanceGet({
          client: apiClient,
          signal,
          query: {
            offset,
            limit,
            ...(studentId ? { student_id: studentId } : {}),
            ...(period ? { date_from: period.from, date_to: period.to } : {}),
          },
        }),
      ),
    signal,
  );
}

export async function saveAttendance(id: string, records: MarkAttendanceBatch["records"]) {
  return apiData(
    await markBatchApiV1ClassbookLessonsEntryIdAttendancePut({
      client: apiClient,
      path: { entry_id: id },
      body: { records },
    }),
  );
}

export async function getAttendanceReview(
  period: { from: string; to: string },
  signal?: AbortSignal,
) {
  return collectPages(
    async (offset, limit) =>
      apiData(
        await attendanceReviewApiV1ClassbookAttendanceReviewGet({
          client: apiClient,
          signal,
          query: { offset, limit, date_from: period.from, date_to: period.to },
        }),
      ),
    signal,
  );
}

export async function resolveAttendance(body: AttendanceResolutionBatch) {
  return apiData(
    await resolveAttendanceApiV1ClassbookAttendanceResolutionPost({ client: apiClient, body }),
  );
}
