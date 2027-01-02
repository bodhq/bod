import type {
  CreateGroupFromFilter,
  MembershipConfirmation,
  MembershipPlan,
  MembershipSelection,
  RevisionCommand,
} from "@bod/api-client/types.gen";

import {
  confirmApiV1SchoolTeachingGroupsFilterPreviewsPreviewIdConfirmPost,
  createPreviewApiV1SchoolTeachingGroupsFilterPreviewsPost,
  readPreviewApiV1SchoolTeachingGroupsFilterPreviewsPreviewIdGet,
} from "@bod/api-client/sdk.gen";
import { zMembershipSelection } from "@bod/api-client/zod.gen";
import { apiClient, apiData, request, requireValue, useDomainCommand } from "@bod/core";

export const membershipLimit = requireValue(
  zMembershipSelection.shape.student_ids.toJSONSchema().maxItems,
);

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

export function membershipPreview(
  id: string,
  selection: MembershipSelection,
  signal?: AbortSignal,
) {
  return request<MembershipPlan>(
    "POST",
    `/api/v1/school/teaching-groups/${id}/memberships/preview`,
    { body: selection, signal },
  );
}

export function useMembershipChange() {
  const command = useDomainCommand("module-records");
  return (id: string, selection: MembershipSelection, revision: string) => {
    const body: Omit<MembershipConfirmation, "command_id"> = {
      selection,
      expected_revision: revision,
    };
    return command.mutateAsync({
      path: `/api/v1/school/teaching-groups/${id}/memberships/confirm`,
      body,
    });
  };
}
