import type { MentionPerson, People } from "../mentions";

import {
  AttachmentQueue,
  Button,
  EmojiPicker,
  ErrorState,
  FileInput,
  LoadingState,
  mediaAccept,
  mediaImageAccept,
  NavigationButton,
  observeScrollEdges,
  Popover,
  ProfilePreview,
  SelectionButton,
  Stack,
  searchText,
  Textarea,
  useAuthUser,
  useContainerMatch,
  useMediaSelection,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { AtSign, Paperclip, Send, Smile, X } from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { sendLimits } from "../limits";
import { asContent, changeText, insertText, resolveMentions } from "../mentions";
import { groupAudience } from "../queries";
import { emptyDraft, useChatDraft, useChatSession } from "./ChatSession";
import { ComposerMenu } from "./ComposerMenu";
import { GroupAudience } from "./GroupAudience";
import { draftKey, useOutbox } from "./Outbox";
import { ReplyPreview } from "./ReplyPreview";

const wideEditor = (rem: number) => 11 * rem;

export function Composer({
  conversationId,
  threadId,
  channel,
  input,
  people,
  allowEveryone,
  enabled,
  afterSubmit,
  dropTarget,
  onOpenOriginal,
  editLast,
}: {
  conversationId: string;
  threadId: string;
  channel: boolean;
  input: RefObject<HTMLTextAreaElement | null>;
  people: People;
  allowEveryone: boolean;
  enabled: boolean;
  afterSubmit: () => void;
  onOpenOriginal: (id: string) => void;
  editLast: RefObject<(() => void) | null>;
  dropTarget: RefObject<HTMLDivElement | null>;
}) {
  const { t } = useTranslation("communication");
  const chooseFiles = useMediaSelection();
  const user = useAuthUser();
  const can = usePermissions();
  const canUpload = can("profile.self.update") || can("media.upload");
  const [showGroup, setShowGroup] = useState(false);
  const key = draftKey(conversationId, threadId);
  const session = useChatSession();
  const focusRequested = session.composeFor === key;
  useEffect(() => {
    if (!enabled || !focusRequested || !input.current) return;
    session.composeFor = "";
    input.current.focus({ preventScroll: true });
  }, [enabled, focusRequested, session, input]);
  const { draft, deferred, update } = useChatDraft(key);
  const { body, reply, files, records = [] } = draft;
  function removeDraftItem(changes: Partial<typeof draft>) {
    update({ ...draft, ...changes });
    input.current?.focus();
  }
  // revize plati pro vsechny zminene skupiny v poradi ve zprave
  const groups = draft.mentions.flatMap(({ group }) => (group ? [group] : []));
  const audience = useQuery(groupAudience(conversationId, groups));
  const showPrompt = useContainerMatch(input, wideEditor);
  const destination = threadId ? t("threadMessage") : channel ? t("channelPost") : undefined;
  const touch = window.matchMedia?.("(pointer: coarse)").matches;
  const sendLabel = t(threadId ? "sendToThread" : channel ? "sendPost" : "send");
  const { pending, submit } = useOutbox();
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [caret, setCaret] = useState(-1);
  const [selected, setSelected] = useState(0);
  const listId = useId();
  const hint = useId();
  const formId = useId();
  const token =
    caret >= 0 ? body.slice(0, caret).match(/(?:^|[\s([{"'„])@([^@\n]{0,100})$/u) : null;
  const start = token ? caret - (token[1]?.length ?? 0) - 1 : -1;
  const query = searchText(token?.[1] ?? "");
  const suggestions: (MentionPerson | "everyone")[] = [];
  const searching = token && !draft.mentions.some((m) => m.start === start);
  if (searching) {
    const matches = [...people.values()].filter(
      (person) =>
        searchText(person.name).includes(query) ||
        (person.username && searchText(person.username).includes(query)),
    );
    suggestions.push(...matches.filter((person) => person.id !== user?.id).slice(0, 6));
    const own = matches.find((person) => person.id === user?.id);
    if (own) suggestions.push(own);
    if (
      allowEveryone &&
      !draft.mentionAll &&
      ["vsichni", "everyone"].some((word) => word.startsWith(query))
    ) {
      suggestions.push("everyone");
    }
  }
  const index = Math.min(selected, suggestions.length - 1);
  const acceptFiles = (incoming: File[]) => {
    if (!canUpload || !enabled) return;
    const selection = chooseFiles(files, incoming);
    if (selection.files.length + records.length > sendLimits.attachments) {
      setError(t("shared.limit", { limit: sendLimits.attachments }));
      return;
    }
    if (selection.files.length > files.length) update({ ...draft, files: selection.files });
    setError(selection.error);
  };
  const onFiles = useRef(acceptFiles);
  useEffect(() => {
    onFiles.current = acceptFiles;
  });
  useEffect(() => {
    const element = dropTarget.current;
    if (!element) return;
    const drag = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = canUpload && enabled ? "copy" : "none";
      if (canUpload && enabled) element.dataset.drop = "true";
    };
    const leave = (event: DragEvent) => {
      if (event.relatedTarget instanceof Node && element.contains(event.relatedTarget)) return;
      delete element.dataset.drop;
    };
    const drop = (event: DragEvent) => {
      delete element.dataset.drop;
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      onFiles.current([...event.dataTransfer.files]);
    };
    element.addEventListener("dragover", drag);
    element.addEventListener("dragleave", leave);
    element.addEventListener("drop", drop);
    return () => {
      element.removeEventListener("dragover", drag);
      element.removeEventListener("dragleave", leave);
      element.removeEventListener("drop", drop);
      delete element.dataset.drop;
    };
  }, [dropTarget, canUpload, enabled]);

  const insertAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    const position = insertAt.current;
    if (position === null) return;
    insertAt.current = null;
    input.current?.focus({ preventScroll: true });
    input.current?.setSelectionRange(position, position);
  });

  function insert(text: string, recipient?: MentionPerson | "everyone") {
    const field = input.current;
    if (!field) return;
    const begin = recipient ? start : field.selectionStart;
    const end = recipient ? caret : field.selectionEnd;
    if (body.length + text.length - (end - begin) > sendLimits.body) return;
    const next = insertText(
      draft,
      begin,
      end,
      text,
      recipient === "everyone" ? undefined : recipient?.id,
    );
    insertAt.current = begin + text.length;
    update(recipient === "everyone" ? { ...next, mentionAll: true } : next);
    setCaret(-1);
  }
  function startMention() {
    const field = input.current;
    if (!field) return;
    const before = body.slice(0, field.selectionStart);
    const marker = !before || /\s$/u.test(before) ? "@" : " @";
    if (body.length + marker.length - (field.selectionEnd - field.selectionStart) > sendLimits.body)
      return;
    insert(marker);
    setSelected(0);
    setCaret(before.length + marker.length);
  }
  function choose(person: MentionPerson | "everyone") {
    if (person === "everyone") insert("", person);
    else insert(`@${person.name} `, person);
  }
  const allowed =
    enabled &&
    (!groups.length || (audience.isSuccess && !audience.isFetching && audience.data.count > 0)) &&
    (!draft.mentionAll || allowEveryone) &&
    !pending[key] &&
    (!!body.trim() || !!files.length || !!records.length);
  function send() {
    if (!allowed) return;
    if (files.length + records.length > sendLimits.attachments) {
      setError(t("shared.limit", { limit: sendLimits.attachments }));
      return;
    }
    const resolved = resolveMentions(draft, people);
    if (asContent(resolved).content.length > sendLimits.content) {
      setError(t("chat.mentionLimit"));
      return;
    }
    if (!submit(conversationId, threadId, resolved, audience.data?.revision)) return;
    if (deferred) session.restoreAfterSubmit(key);
    else update(emptyDraft);
    setCaret(-1);
    setError("");
    afterSubmit();
    input.current?.focus({ preventScroll: true });
  }
  function browse(accept = mediaAccept) {
    if (!fileInput.current) return;
    fileInput.current.accept = accept;
    fileInput.current.click();
  }
  return (
    <div className="communication-composer">
      <div ref={observeScrollEdges} className="communication-compose-extras">
        {deferred && (
          <Stack spacing="label">
            <span>{t("chat.deferred")}</span>
            <NavigationButton
              size="default"
              aria-label={t("chat.swapDraft")}
              onClick={() => {
                session.restore(key, deferred);
                setCaret(-1);
                setError("");
                input.current?.focus();
              }}
            >
              {t("chat.swapDraft")}
            </NavigationButton>
          </Stack>
        )}
        {error && (
          <div role="alert" className="communication-composer-error">
            {error}
            <NavigationButton aria-label={t("chat.cancel")} onClick={() => setError("")}>
              <X />
            </NavigationButton>
          </div>
        )}
        {groups.length > 0 &&
          (audience.isError ? (
            <ErrorState error={audience.error} onRetry={audience.refetch} />
          ) : audience.isPending ? (
            <LoadingState />
          ) : (
            <div className="communication-reply-draft" role="status">
              <AtSign size={17} aria-hidden="true" />
              <span>{t("notice.people", { count: audience.data.count })}</span>
            </div>
          ))}
        {draft.mentionAll && (
          <DraftItem
            label={t("chat.cancelEveryone")}
            onRemove={() => removeDraftItem({ mentionAll: false })}
          >
            <AtSign size={17} aria-hidden="true" />
            <span role="status">{t("chat.notifyEveryone")}</span>
          </DraftItem>
        )}
        {reply && (
          <DraftItem
            label={t("cancelReply")}
            onRemove={() => removeDraftItem({ reply: undefined })}
          >
            <NavigationButton
              size="default"
              title={t("workspace.openOriginal")}
              aria-label={t("workspace.openOriginal")}
              onClick={() => onOpenOriginal(reply.id)}
            >
              <ReplyPreview
                author={people.get(reply.sent_by)?.name ?? t("reply")}
                message={reply}
              />
            </NavigationButton>
          </DraftItem>
        )}
        {showGroup && allowEveryone && (
          <GroupAudience
            conversation={conversationId}
            close={() => setShowGroup(false)}
            insert={(group, name) => {
              const label = `@${name}`;
              const start = body.length + (body && !/\s$/u.test(body) ? 1 : 0);
              if (start + label.length + 1 > sendLimits.body) return;
              update({
                ...draft,
                body: `${body.padEnd(start)}${label} `,
                mentions: [...draft.mentions, { group, start, end: start + label.length }],
              });
              insertAt.current = start + label.length + 1;
            }}
          />
        )}
        {records.map((record, index) => (
          <DraftItem
            key={record.item.source_type + record.item.source_id}
            label={t("shared.detach", { title: record.title })}
            onRemove={() => removeDraftItem({ records: records.filter((_, i) => i !== index) })}
          >
            <span>{record.title}</span>
          </DraftItem>
        ))}
        <AttachmentQueue files={files} onChange={(files) => removeDraftItem({ files })} />
      </div>
      {searching && query && !suggestions.length && !/\s/u.test(token[1] ?? "") && (
        <small role="status" className="communication-note">
          {t("chat.noMention")}
        </small>
      )}
      {!!suggestions.length && (
        <fieldset
          ref={observeScrollEdges}
          className="ui-selection-list communication-suggestions"
          id={listId}
          aria-label={t("chat.mentions")}
        >
          {suggestions.map((person, i) => (
            <SelectionButton
              variant="quiet"
              id={listId + i}
              key={person === "everyone" ? person : person.id}
              tabIndex={-1}
              onMouseDown={(event) => event.preventDefault()}
              selected={i === index}
              onClick={() => choose(person)}
            >
              {person === "everyone" ? (
                <>
                  <AtSign size={18} />
                  {t("chat.notifyEveryone")}
                </>
              ) : (
                <ProfilePreview
                  name={person.name}
                  detail={person.username && `@${person.username}`}
                  avatarUrl={person.avatar_url}
                />
              )}
            </SelectionButton>
          ))}
          <span className="sr-only" role="status">
            {suggestions[index] === "everyone"
              ? t("chat.notifyEveryone")
              : suggestions[index]?.name}
          </span>
        </fieldset>
      )}
      <FileInput ref={fileInput} multiple accept={mediaAccept} onFiles={acceptFiles} />
      <div className="communication-compose-line">
        {enabled && (
          <ComposerMenu
            conversationId={conversationId}
            references={true}
            onGroup={allowEveryone ? () => setShowGroup(true) : undefined}
            onAttach={(record) => {
              if (
                records.some(
                  (row) =>
                    row.item.source_id === record.item.source_id &&
                    row.item.source_type === record.item.source_type,
                )
              )
                return;
              if (records.length + files.length >= sendLimits.attachments) {
                setError(t("shared.limit", { limit: sendLimits.attachments }));
                return;
              }
              update({ ...draft, records: [...records, record] });
              input.current?.focus();
            }}
            canUpload={canUpload}
            disabled={!enabled}
            onFiles={() => browse()}
            onMention={people.size ? startMention : undefined}
            onPhotos={() => browse(mediaImageAccept)}
          />
        )}
        {enabled && canUpload && (
          <NavigationButton
            className="communication-attach"
            aria-label={t("attachFiles")}
            title={t("attachFiles")}
            onClick={() => browse()}
          >
            <Paperclip size={18} />
          </NavigationButton>
        )}
        {enabled && people.size > 0 && (
          <NavigationButton
            className="communication-mention"
            aria-label={t("chat.mentions")}
            title={t("chat.mentions")}
            onClick={startMention}
          >
            <AtSign size={18} />
          </NavigationButton>
        )}
        <div className="communication-editor ui-composer-field">
          <form
            id={formId}
            className="communication-compose-form"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <span id={hint} className="sr-only">
              {t(touch ? "touchSendHint" : "sendHint")}
            </span>
            <Textarea
              ref={input}
              rows={1}
              autoGrow
              disabled={!enabled}
              aria-label={destination ?? t("message")}
              placeholder={
                threadId
                  ? t("reply")
                  : showPrompt
                    ? (destination ?? t("writeMessage"))
                    : t("message")
              }
              aria-describedby={hint}
              enterKeyHint={touch ? "enter" : "send"}
              onBlur={(event) => {
                if (
                  !(
                    event.relatedTarget instanceof Node &&
                    document.getElementById(listId)?.contains(event.relatedTarget)
                  )
                )
                  setCaret(-1);
              }}
              aria-controls={suggestions.length ? listId : undefined}
              aria-autocomplete="list"
              value={body}
              maxLength={sendLimits.body}
              onPaste={(event) => {
                if (canUpload && event.clipboardData.files.length) {
                  event.preventDefault();
                  acceptFiles([...event.clipboardData.files]);
                }
              }}
              onChange={(event) => {
                const next = changeText(draft, event.target.value, event.target.selectionStart);
                update(!next.body && !next.files.length ? { ...next, mentionAll: false } : next);
                setCaret(event.target.selectionStart);
                setSelected(0);
                setError("");
              }}
              onClick={(event) => {
                setSelected(0);
                setCaret(event.currentTarget.selectionStart);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (suggestions.length) {
                  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                    event.preventDefault();
                    const next =
                      (index + (event.key === "ArrowDown" ? 1 : -1) + suggestions.length) %
                      suggestions.length;
                    setSelected(next);
                    document.getElementById(listId + next)?.scrollIntoView({ block: "nearest" });
                    return;
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    setCaret(-1);
                    return;
                  }
                  if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
                    event.preventDefault();
                    const person = suggestions[index];
                    if (!person) return;
                    choose(person);
                    return;
                  }
                  if (["ArrowLeft", "ArrowRight", "Home", "End", "Tab"].includes(event.key))
                    setCaret(-1);
                }
                if (
                  event.key === "ArrowUp" &&
                  !body &&
                  !files.length &&
                  !records.length &&
                  !reply &&
                  !draft.mentionAll &&
                  !pending[key] &&
                  !event.shiftKey &&
                  !event.metaKey &&
                  !event.altKey &&
                  !event.ctrlKey &&
                  editLast.current
                ) {
                  event.preventDefault();
                  editLast.current();
                  return;
                }
                if (event.key === "Escape" && reply) {
                  event.preventDefault();
                  event.stopPropagation();
                  update({ ...draft, reply: undefined });
                  return;
                }
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  (!touch || event.ctrlKey || event.metaKey)
                ) {
                  event.preventDefault();
                  send();
                }
              }}
            />
          </form>
          <Popover
            lazy
            size="compact"
            align="end"
            label={t("chat.emoji")}
            trigger={(props) => (
              <NavigationButton
                {...props}
                aria-label={t("chat.emoji")}
                title={t("chat.emoji")}
                disabled={!enabled}
              >
                <Smile size={19} />
              </NavigationButton>
            )}
          >
            {(close) => (
              <EmojiPicker
                autoFocus={!touch}
                onSelect={(emoji) => {
                  close();
                  insert(emoji);
                }}
              />
            )}
          </Popover>
          {body.length >= sendLimits.body * 0.95 && (
            <span className="communication-limit" role="status">
              {t("characterBudget", { count: sendLimits.body - body.length })}
            </span>
          )}
          <Button
            type="submit"
            form={formId}
            size="icon"
            aria-label={sendLabel}
            title={sendLabel}
            disabled={!allowed}
          >
            <Send size={18} />
          </Button>
        </div>
      </div>
    </div>
  );
}

function DraftItem({
  children,
  label,
  onRemove,
}: {
  children: ReactNode;
  label: string;
  onRemove: () => void;
}) {
  return (
    <div className="communication-reply-draft">
      {children}
      <NavigationButton aria-label={label} onClick={onRemove}>
        <X size={17} />
      </NavigationButton>
    </div>
  );
}
