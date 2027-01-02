import type {
  AttendanceResolutionBatch,
  AttendanceReviewApiV1ClassbookAttendanceReviewGetData,
  MarkAttendanceBatch,
} from "@bod/api-client/types.gen";

import {
  attendanceReviewApiV1ClassbookAttendanceReviewGet,
  markBatchApiV1ClassbookLessonsEntryIdAttendancePut,
  myAttendanceApiV1ClassbookMyAttendanceGet,
  remindersApiV1ClassbookAttendanceRecordIdRemindersGet,
  resolveAttendanceApiV1ClassbookAttendanceResolutionPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages, i18n, useDomainCommand } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export function useAttendanceReminders(record: string) {
  const scope = "attendance-reminders";
  const recipients = useQuery({
    queryKey: [scope, record],
    gcTime: 0,
    queryFn: async ({ signal }) =>
      apiData(
        await remindersApiV1ClassbookAttendanceRecordIdRemindersGet({
          client: apiClient,
          signal,
          path: { record_id: record },
        }),
      ),
  });
  const command = useDomainCommand(scope);
  return {
    recipients,
    pending: command.isPending,
    error: command.error,
    send: async (recipient: string) => {
      await command.mutateAsync({
        path: `/api/v1/classbook/attendance/${record}/reminders`,
        body: { recipient_id: recipient },
        refresh: (key) => key[1] === record,
      });
    },
  };
}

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
  const stored = apiData(
    await markBatchApiV1ClassbookLessonsEntryIdAttendancePut({
      client: apiClient,
      path: { entry_id: id },
      body: { records },
    }),
  );
  const pending = new Set(records.map((record) => record.student_id));
  if (
    stored.length !== records.length ||
    stored.some((row) => row.classbook_entry_id !== id || !pending.delete(row.student_id))
  )
    throw new Error(i18n.t("classbook:copy.attendanceNotVerified"));
  return stored;
}

export type AttendanceReviewFilter = NonNullable<
  NonNullable<AttendanceReviewApiV1ClassbookAttendanceReviewGetData["query"]>["review_filter"]
>;

export async function getAttendanceReview(
  period: { from: string; to: string },
  signal?: AbortSignal,
  reviewFilter: AttendanceReviewFilter = "all",
) {
  return collectPages(
    async (offset, limit) =>
      apiData(
        await attendanceReviewApiV1ClassbookAttendanceReviewGet({
          client: apiClient,
          signal,
          query: {
            offset,
            limit,
            date_from: period.from,
            date_to: period.to,
            review_filter: reviewFilter,
          },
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
