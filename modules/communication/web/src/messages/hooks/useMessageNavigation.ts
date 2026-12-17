import type { ChannelRead } from "@bod/api-client";

import { useQueryValue } from "@bod/core";

export function useMessageNavigation(channels?: ReadonlyMap<string, ChannelRead>) {
  const [, select] = useQueryValue("conversation");
  const [, setSearch] = useQueryValue("search");
  return {
    openMessage(conversationId: string, messageId: string) {
      const channel = channels?.get(conversationId);
      select(conversationId, {
        message: messageId,
        search: "",
        thread: "",
        panel: "closed",
        teamView: "",
        team: channel?.team_id ?? "",
        pane: channel ? "teams" : "chats",
      });
    },
    searchByAuthor(authorId: string) {
      setSearch(`author:${authorId}`);
    },
  };
}
