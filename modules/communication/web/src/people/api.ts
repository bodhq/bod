import type { ChannelRule, PermissionSelection, Selection } from "@bod/api-client";

import {
  previewApiV1CommunicationTargetTargetIdMembersPreviewPost,
  previewRulesApiV1CommunicationTeamsTeamIdChannelsChannelIdPermissionsPreviewPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export type AccessChange =
  | { target: "teams" | "conversations"; id: string; operation: "add" | "remove"; users: string[] }
  | { target: "channels"; id: string; teamId: string; rules: ChannelRule[] };

export async function previewAccess(
  change: AccessChange,
  fullHistory: boolean,
  signal: AbortSignal,
) {
  const history = fullHistory ? "all" : "since_join";
  if (change.target === "channels") {
    const selection: PermissionSelection = {
      rules: change.rules.map((rule) =>
        rule.history_access ? { ...rule, history_access: history } : rule,
      ),
    };
    const plan = apiData(
      await previewRulesApiV1CommunicationTeamsTeamIdChannelsChannelIdPermissionsPreviewPost({
        client: apiClient,
        signal,
        path: { team_id: change.teamId, channel_id: change.id },
        body: selection,
      }),
    );
    return {
      path: `/api/v1/communication/teams/${change.teamId}/channels/${change.id}/permissions/confirm`,
      body: { selection, expected_revision: plan.preview_revision },
      count: plan.count,
      ready: plan.confirmation_available,
      blocker: plan.blocker,
    };
  }
  const selection: Selection = {
    operation: change.operation,
    user_ids: change.users,
    ...(change.operation === "add" ? { history_access: history } : {}),
  };
  const plan = apiData(
    await previewApiV1CommunicationTargetTargetIdMembersPreviewPost({
      client: apiClient,
      signal,
      path: { target: change.target, target_id: change.id },
      body: selection,
    }),
  );
  return {
    path: `/api/v1/communication/${change.target}/${change.id}/members/confirm`,
    body: { selection, expected_revision: plan.preview_revision },
    count: plan.added.length + plan.removed.length,
    ready: plan.confirmation_available,
    blocker: plan.blockers[0],
  };
}
