import type { ChannelRule, PermissionSelection, Selection } from "@bod/api-client";

import {
  previewApiV1CommunicationTargetTargetIdMembersPreviewPost,
  previewRulesApiV1CommunicationTeamsTeamIdChannelsChannelIdPermissionsPreviewPost,
} from "@bod/api-client/sdk.gen";
import { zConfirmBatch, zPermissionConfirmation } from "@bod/api-client/zod.gen";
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
    // každé vybrané pravidlo musí být zahrnuto v potvrzovaném náhledu
    const complete =
      plan.count === change.rules.length &&
      zPermissionConfirmation.shape.expected_revision.safeParse(plan.preview_revision).success;
    return {
      path: `/api/v1/communication/teams/${change.teamId}/channels/${change.id}/permissions/confirm`,
      body: { selection, expected_revision: plan.preview_revision },
      count: plan.count,
      ready: complete && plan.confirmation_available && !plan.blocker,
      blocker: plan.blocker ?? (complete ? null : "invalid_preview"),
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
  // server může vynechat už provedené změny, nesmí přidat jiného člena
  const adding = change.operation === "add";
  const changed = adding ? plan.added : plan.removed;
  const opposite = adding ? plan.removed : plan.added;
  const selected = new Set(change.users);
  const matches =
    zConfirmBatch.shape.expected_revision.safeParse(plan.preview_revision).success &&
    !opposite.length &&
    new Set(changed).size === changed.length &&
    changed.every((id) => selected.has(id));
  return {
    path: `/api/v1/communication/${change.target}/${change.id}/members/confirm`,
    body: { selection, expected_revision: plan.preview_revision },
    count: matches ? changed.length : 0,
    ready: matches && plan.confirmation_available && !plan.blockers.length,
    blocker: plan.blockers[0] ?? (matches ? null : "invalid_preview"),
  };
}
