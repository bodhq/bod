import type { Decision } from "@bod/api-client/types.gen";

import {
  decideBatchApiV1ClassbookExcuseRequestsRequestIdDecidePost,
  excuseInboxApiV1ClassbookExcuseInboxGet,
  myExcusesApiV1ClassbookMyExcuseRequestsGet,
  readExcuseApiV1ClassbookExcuseRequestsRequestIdGet,
  requestExcuseApiV1ClassbookExcuseRequestsPost,
  withdrawApiV1ClassbookExcuseRequestsRequestIdWithdrawPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages, i18n as moduleI18n } from "@bod/core";

export async function getMyExcuses(signal?: AbortSignal) {
  return collectPages(
    async (offset, limit) =>
      apiData(
        await myExcusesApiV1ClassbookMyExcuseRequestsGet({
          client: apiClient,
          signal,
          query: { offset, limit },
        }),
      ),
    signal,
  );
}

export async function getExcuseInbox(signal?: AbortSignal) {
  return collectPages(
    async (offset, limit) =>
      apiData(
        await excuseInboxApiV1ClassbookExcuseInboxGet({
          client: apiClient,
          signal,
          query: { offset, limit },
        }),
      ),
    signal,
  );
}

export async function getExcuseDetail(id: string, signal?: AbortSignal) {
  const detail = apiData(
    await readExcuseApiV1ClassbookExcuseRequestsRequestIdGet({
      client: apiClient,
      signal,
      path: { request_id: id },
    }),
  );
  return {
    ...detail,
    items: [...detail.items].sort(
      (a, b) =>
        Date.parse(a.starts_at) - Date.parse(b.starts_at) ||
        a.item.attendance_record_id.localeCompare(b.item.attendance_record_id),
    ),
  };
}

export async function decideExcuse(
  requestId: string,
  recordIds: string[],
  decision: Decision["decision"],
  note: string,
) {
  return apiData(
    await decideBatchApiV1ClassbookExcuseRequestsRequestIdDecidePost({
      client: apiClient,
      path: { request_id: requestId },
      body: { record_ids: recordIds, decision, note: note.trim() || null },
    }),
  );
}

export async function submitExcuse(studentId: string, reason: string, recordIds: string[]) {
  if (!reason.trim())
    throw new Error(moduleI18n.t("classbook:copy.enterAReasonForExcusingTheAbsence"));
  if (!recordIds.length || recordIds.length > 100)
    throw new Error(moduleI18n.t("classbook:copy.selectBetween1And100Absences"));
  return apiData(
    await requestExcuseApiV1ClassbookExcuseRequestsPost({
      client: apiClient,
      body: {
        student_id: studentId,
        reason: reason.trim(),
        attendance_record_ids: [...new Set(recordIds)],
      },
    }),
  );
}

export async function withdrawExcuse(requestId: string) {
  return apiData(
    await withdrawApiV1ClassbookExcuseRequestsRequestIdWithdrawPost({
      client: apiClient,
      path: { request_id: requestId },
    }),
  );
}
