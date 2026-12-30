import type { ConversationView } from "@bod/api-client";

import { useQueryValue, useRouter } from "@bod/core";
import { useQueryClient } from "@tanstack/react-query";

import { useConversationActions } from "../../conversations/api";
import { useChatSession } from "../../messages/components/ChatSession";

function useOpenDirect(navigate: (id: string) => void) {
  const actions = useConversationActions();
  const client = useQueryClient();

  async function open(
    person: { id: string; name: string },
    onOpened?: () => void,
    existing?: ConversationView,
  ) {
    if (actions.isPending) return;
    const origin = window.location.href;
    try {
      const record =
        existing ??
        ((await actions.create({
          kind: "direct",
          title: null,
          member_ids: [person.id],
        })) as ConversationView);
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

  return { open, pending: actions.isPending, error: actions.error };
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
