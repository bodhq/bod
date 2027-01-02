import type { ConversationView } from "@bod/api-client";

import { useAuthUser, useQueryValue, useRouter, useTranslation } from "@bod/core";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useConversationActions } from "../../conversations/api";
import { useChatSession } from "../../messages/components/ChatSession";

export function directPartner(chat: ConversationView, userId?: string) {
  const members = chat.participants;
  if (!userId || !chat.id || chat.kind !== "direct" || members?.length !== 2) return;
  if (members.some((member) => member.id === userId))
    return members.find((member) => member.id !== userId);
}

function useOpenDirect(navigate: (id: string) => void) {
  const user = useAuthUser();
  const { t } = useTranslation("communication");
  const [invalid, setInvalid] = useState<Error | null>(null);
  const actions = useConversationActions();
  const client = useQueryClient();

  async function open(
    person: { id: string; name: string },
    onOpened?: () => void,
    existing?: ConversationView,
  ) {
    if (actions.isPending || !user || person.id === user.id) return;
    setInvalid(null);
    const origin = window.location.href;
    try {
      const record =
        existing ??
        ((await actions.create({
          kind: "direct",
          title: null,
          member_ids: [person.id],
        })) as ConversationView);
      // Creation can return only the conversation header. Listed chats include both members.
      if (
        !record?.id?.trim() ||
        record.kind !== "direct" ||
        ((existing || record.participants?.length) &&
          directPartner(record, user.id)?.id !== person.id)
      ) {
        setInvalid(new Error(t("conversationUnavailable")));
        return;
      }
      client.setQueryData<ConversationView>(
        ["communication", "conversation", record.id],
        (known) => known ?? { ...record, display_title: record.display_title || person.name },
      );
      if (window.location.href === origin) {
        onOpened?.();
        navigate(record.id);
      }
    } catch {
      // chybu zobrazuje stav prikazu u ovladace
    }
  }

  return { open, pending: actions.isPending, error: invalid ?? actions.error };
}

export function useDirectConversation() {
  const session = useChatSession();
  const [, select] = useQueryValue("conversation");
  return useOpenDirect((id) => {
    session.composeFor = id;
    select(id, {
      pane: "chats",
      create: "",
      team: "",
      teamView: "",
      inbox: "",
      message: "",
      thread: "",
      search: "",
      panel: "",
    });
  });
}

export function useDirectFromAccount() {
  const router = useRouter();
  return useOpenDirect((id) =>
    router.push(`/app/communication?conversation=${encodeURIComponent(id)}&compose=1`),
  );
}
