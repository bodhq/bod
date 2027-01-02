import {
  zConversationsApiV1CommunicationConversationsGetQuery as conversations,
  zMembersApiV1CommunicationConversationsConversationIdMembersGetQuery as members,
  zMessagesApiV1CommunicationConversationsConversationIdMessagesGetQuery as messages,
  zAcknowledgementRecipientsApiV1CommunicationMessagesMessageIdAcknowledgementsRecipientsGetQuery as recipients,
  zSavedMessagesApiV1CommunicationSavedMessagesGetQuery as saved,
  zSearchMessagesApiV1CommunicationSearchMessagesGetQuery as search,
  zSharedApiV1CommunicationConversationsConversationIdSharedGetQuery as shared,
  zEditMessage,
  zHideMessage,
  zNewConversation,
  zSendMessage,
} from "@bod/api-client/zod.gen";
import { requireValue } from "@bod/core";

const send = zSendMessage.shape;
const edit = zEditMessage.shape;

export const moderationReasonLimit = requireValue(zHideMessage.shape.reason.maxLength);

export const sendLimits = {
  body: requireValue(send.body.unwrap().unwrap().maxLength),
  attachments: requireValue(send.attachments.unwrap().unwrap().toJSONSchema().maxItems),
  content: requireValue(send.content.unwrap().toJSONSchema().maxItems),
};

export const editLimits = {
  body: requireValue(edit.body.maxLength),
  content: requireValue(edit.content.unwrap().toJSONSchema().maxItems),
};

export const conversationTitleLimit = requireValue(
  zNewConversation.shape.title.unwrap().unwrap().maxLength,
);
export const conversationQueryLimit = requireValue(
  conversations.shape.q.unwrap().unwrap().maxLength,
);
export const sharedQueryLimit = requireValue(shared.shape.q.unwrap().unwrap().maxLength);
export const searchQueryLimit = requireValue(search.shape.q.unwrap().unwrap().maxLength);
export const conversationPageSize = requireValue(
  conversations.shape.limit.unwrap().unwrap().maxValue,
);
export const searchPageSize = search.shape.limit.parse(undefined);
export const savedPageSize = saved.shape.limit.parse(undefined);
export const messagePageSize = messages.shape.limit.parse(undefined);
// Context fetches one extra row to detect whether the next page exists.
export const contextPageSize = Math.min(
  messagePageSize,
  requireValue(messages.shape.limit.unwrap().unwrap().maxValue) - 1,
);
export const memberPageSize = members.shape.limit.parse(undefined);
export const recipientPageSize = recipients.shape.limit.parse(undefined);
