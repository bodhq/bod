import {
  zChannelCreate,
  zNewConversation,
  zSelection,
  zTeamCreate,
  zTeamSyncCommand,
} from "@bod/api-client/zod.gen";
import { requireValue } from "@bod/core";

export const memberLimits = {
  conversation: requireValue(zNewConversation.shape.member_ids.toJSONSchema().maxItems),
  team: requireValue(zTeamCreate.shape.member_ids.unwrap().toJSONSchema().maxItems),
  channel: requireValue(zChannelCreate.shape.member_ids.unwrap().toJSONSchema().maxItems),
  access: requireValue(zSelection.shape.user_ids.unwrap().toJSONSchema().maxItems),
  adoption: requireValue(zTeamSyncCommand.shape.adopt_user_ids.unwrap().toJSONSchema().maxItems),
};
