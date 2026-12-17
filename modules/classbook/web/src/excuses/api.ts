import {
  excuseInboxApiV1ClassbookExcuseInboxGet,
  myExcusesApiV1ClassbookMyExcuseRequestsGet,
  readExcuseApiV1ClassbookExcuseRequestsRequestIdGet,
  withdrawApiV1ClassbookExcuseRequestsRequestIdWithdrawPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages } from "@bod/core";

export async function getMyExcuses(signal?: AbortSignal, status?: "open" | "closed" | "withdrawn") {
  return collectPages(
    async (offset, limit) =>
      apiData(
        await myExcusesApiV1ClassbookMyExcuseRequestsGet({
          client: apiClient,
          signal,
          query: { offset, limit, ...(status ? { status } : {}) },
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

export async function withdrawExcuse(requestId: string) {
  try {
    return apiData(
      await withdrawApiV1ClassbookExcuseRequestsRequestIdWithdrawPost({
        client: apiClient,
        path: { request_id: requestId },
      }),
    );
  } catch (error) {
    // po nejiste odpovedi overime skutecny stav, nikoli dalsi zapis
    try {
      const current = await getExcuseDetail(requestId);
      if (current.status === "withdrawn") return current;
    } catch {
      // chyba cteni nesmi prekryt puvodni chybu odeslani
    }
    throw error;
  }
}
