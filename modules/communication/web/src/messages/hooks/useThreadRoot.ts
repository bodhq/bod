import { useTranslation } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useCommunicationLive } from "../../realtime/components/CommunicationUpdates";
import { messageApi } from "../api";

export function useThreadRoot(conversationId: string, id: string) {
  const live = useCommunicationLive();
  const { t } = useTranslation("communication");
  return useQuery({
    queryKey: ["communication", "thread-root", id, conversationId],
    enabled: !!id,
    gcTime: 0,
    refetchInterval: live ? false : 15_000,
    queryFn: async ({ signal }) => {
      const message = await messageApi.get(id, signal);
      if (message.conversation_id !== conversationId || message.id !== id || message.thread_root_id)
        throw new Error(t("workspace.wrongThread"));
      return message;
    },
  });
}
