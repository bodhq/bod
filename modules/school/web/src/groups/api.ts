import type { CreateGroupFromFilter, RevisionCommand } from "@bod/api-client/types.gen";

import {
  confirmApiV1SchoolTeachingGroupsFilterPreviewsPreviewIdConfirmPost,
  createPreviewApiV1SchoolTeachingGroupsFilterPreviewsPost,
  readPreviewApiV1SchoolTeachingGroupsFilterPreviewsPreviewIdGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const GROUP_PREVIEW_PAGE_SIZE = 10;

export const groupApi = {
  preview: async (body: CreateGroupFromFilter) =>
    apiData(
      await createPreviewApiV1SchoolTeachingGroupsFilterPreviewsPost({
        client: apiClient,
        body,
        query: { offset: 0, limit: GROUP_PREVIEW_PAGE_SIZE },
      }),
    ),
  page: async (id: string, offset: number, signal: AbortSignal) =>
    apiData(
      await readPreviewApiV1SchoolTeachingGroupsFilterPreviewsPreviewIdGet({
        client: apiClient,
        path: { preview_id: id },
        query: { offset, limit: GROUP_PREVIEW_PAGE_SIZE },
        signal,
      }),
    ),
  confirm: async (id: string, body: RevisionCommand) =>
    apiData(
      await confirmApiV1SchoolTeachingGroupsFilterPreviewsPreviewIdConfirmPost({
        client: apiClient,
        path: { preview_id: id },
        body,
      }),
    ),
};
