import type { ChannelRead, ConversationView, MessageView } from "@bod/api-client";

import { useState, useSyncExternalStore } from "react";

import { ConversationPane } from "./ConversationPane";

const query = "(min-width: 70rem)";
const snapshot = () => window.matchMedia(query).matches;
const subscribe = (listener: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
};
export function ConversationDetail({
  conversation,
  onClose,
  draft,
  onDraftChange,
  channel,
  focusMessageId,
  onClearFocus,
  getThreadDraft = () => "",
  onThreadDraftChange = () => {},
}: {
  conversation: ConversationView;
  onClose: () => void;
  draft: string;
  onDraftChange: (value: string) => void;
  channel?: ChannelRead;
  focusMessageId?: string;
  onClearFocus?: () => void;
  getThreadDraft?: (rootId: string) => string;
  onThreadDraftChange?: (rootId: string, value: string) => void;
}) {
  const [thread, setThread] = useState<MessageView | null>(null);
  const desktop = useSyncExternalStore(subscribe, snapshot, () => false);
  const rootId = thread?.thread_root_id || thread?.id || "";
  return (
    <div className="communication-thread-layout" data-thread={!!thread || undefined}>
      <ConversationPane
        conversation={conversation}
        onClose={onClose}
        draft={draft}
        onDraftChange={onDraftChange}
        channel={channel}
        active={!thread || desktop}
        onThread={setThread}
        focusMessageId={focusMessageId}
        onClearFocus={onClearFocus}
      />
      {thread && (
        <ConversationPane
          key={rootId}
          conversation={conversation}
          onClose={() => setThread(null)}
          draft={getThreadDraft(rootId)}
          onDraftChange={(value) => onThreadDraftChange(rootId, value)}
          channel={channel}
          threadId={rootId}
        />
      )}
    </div>
  );
}
