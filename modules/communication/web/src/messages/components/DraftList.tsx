import {
  ClearFiltersButton,
  EmptyState,
  SelectionButton,
  SelectionList,
  searchText,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { MessageSquareText, PencilLine } from "lucide-react";
import { useSyncExternalStore } from "react";

import { useConversationTitles } from "../../conversations/api";
import { emptyDraft, useChatDraft, useChatSession } from "./ChatSession";
import { useOutbox } from "./Outbox";

type Resume = (id: string, thread: string) => void;

export function DraftList({
  search,
  selected,
  onResume,
  onClear,
}: {
  search: string;
  selected: string;
  onResume: Resume;
  onClear: () => void;
}) {
  const { t } = useTranslation("communication");
  const session = useChatSession();
  const keys = useSyncExternalStore(session.subscribe, session.draftKeys);
  useSyncExternalStore(session.subscribe, () => (search ? session.draftRevision() : 0));
  const { pending } = useOutbox();
  const [thread] = useQueryValue("thread");
  const ids = new Set([
    ...keys.split(",").filter(Boolean),
    ...Object.keys(pending).filter((key) => pending[key]?.error),
  ]);
  const titleFor = useConversationTitles(ids.size > 0);
  if (!ids.size) return <EmptyState title={t("draftsEmpty")} description={t("draftsHint")} />;
  const needle = searchText(search);
  const rows = [...ids].flatMap((key) => {
    const [id = "", root = ""] = key.split(":");
    const title = titleFor(id) ?? t("conversation");
    const drafts = [pending[key]?.draft, session.draft(key), session.deferred(key)];
    if (
      search &&
      !searchText(
        [
          title,
          ...drafts.flatMap((draft) =>
            draft
              ? [
                  draft.body,
                  ...draft.files.map((f) => f.name),
                  ...(draft.records?.map((r) => r.title) ?? []),
                ]
              : [],
          ),
        ].join(" "),
      ).includes(needle)
    )
      return [];
    return (
      <DraftRow
        key={key}
        draftId={key}
        title={title}
        thread={!!root}
        selected={id === selected && root === thread}
        resume={() => onResume(id, root)}
      />
    );
  });
  return rows.length ? (
    <SelectionList>{rows}</SelectionList>
  ) : (
    <EmptyState
      title={t("noMatches")}
      action={
        search.trim() && (
          <ClearFiltersButton onClick={onClear}>{t("clearSearch")}</ClearFiltersButton>
        )
      }
    />
  );
}

function DraftRow({
  draftId,
  title,
  thread,
  selected,
  resume,
}: {
  draftId: string;
  title: string;
  thread: boolean;
  selected: boolean;
  resume: () => void;
}) {
  const { t } = useTranslation("communication");
  const { draft, deferred } = useChatDraft(draftId);
  const delivery = useOutbox().pending[draftId];
  const value = delivery?.draft ?? (draft === emptyDraft && deferred ? deferred : draft);
  return (
    <li data-chat-row="">
      <SelectionButton
        contentClassName="communication-conversation"
        data-pane-trigger=""
        variant="list"
        selected={selected}
        onClick={resume}
      >
        <span className="communication-row-identity">
          <span className="communication-group-icon">
            {thread ? <MessageSquareText size={18} /> : <PencilLine size={18} />}
          </span>
        </span>
        <span className="communication-conversation-copy">
          <span className="communication-conversation-heading">
            <strong>{title}</strong>
          </span>
          <span className="communication-last">
            <small>
              {delivery?.error
                ? t("chat.failed")
                : value.body.trim() ||
                  value.records?.[0]?.title ||
                  value.files[0]?.name ||
                  t("reply")}
            </small>
          </span>
          {thread && <small>{t("thread")}</small>}
        </span>
      </SelectionButton>
    </li>
  );
}
