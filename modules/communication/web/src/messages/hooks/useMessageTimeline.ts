import type { ConversationView, MessageView } from "@bod/api-client";

import { playMotion, useAuthUser } from "@bod/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useMessages } from "../../conversations/api";
import { useMessageContext } from "../api";
import { type Position, useChatSession } from "../components/ChatSession";
import { draftKey } from "../components/Outbox";

function distance(node: HTMLElement, stream: HTMLElement) {
  return node.getBoundingClientRect().top - stream.getBoundingClientRect().top;
}

function capture(stream: HTMLElement, atEnd: boolean): Position {
  const { top, left, width } = stream.getBoundingClientRect();
  const hit = atEnd
    ? null
    : document.elementFromPoint(left + width / 2, top + 12)?.closest<HTMLElement>("[data-message]");
  const first = atEnd
    ? undefined
    : hit && stream.contains(hit)
      ? hit
      : Array.from(stream.querySelectorAll<HTMLElement>("[data-message]")).find(
          (item) => item.getBoundingClientRect().bottom > top,
        );
  return {
    id: first?.dataset.message ?? "",
    offset: first ? distance(first, stream) : 0,
    top: stream.scrollTop,
    atEnd,
  };
}

function locate(stream: HTMLElement, id: string) {
  return stream.querySelector<HTMLElement>(`[data-message="${CSS.escape(id)}"]`);
}

function restore(stream: HTMLElement, position: Position) {
  if (position.atEnd) {
    stream.scrollTop = stream.scrollHeight;
    return;
  }
  const node = position.id && locate(stream, position.id);
  const top = node ? stream.scrollTop + distance(node, stream) - position.offset : position.top;
  // i zapis stejne pozice prerusi plynuly posun k nove reakci
  if (stream.scrollTop !== top) stream.scrollTop = top;
}

function highlight(node: HTMLElement) {
  node.dataset.highlight = "true";
  const remove = () => {
    delete node.dataset.highlight;
  };
  window.setTimeout(remove, 1800);
}

function firstUnread(items: MessageView[], count: number, user?: string) {
  if (!count) return;
  const incoming = items.filter((row) => row.sent_by !== user && !row.deleted_at);
  return incoming.at(-count)?.id;
}

export function useMessageTimeline(
  conversation: ConversationView,
  threadId: string,
  focusId: string,
  active: boolean,
  rootsOnly: boolean,
  root?: MessageView,
) {
  const { id } = conversation;
  const user = useAuthUser();
  const { positions } = useChatSession();
  const key = draftKey(id, threadId);
  const messages = useMessages(id, threadId, false, !focusId);
  const context = useMessageContext(id, focusId);
  const loadingOlder = focusId ? context.isFetchingPreviousPage : messages.isFetchingNextPage;
  const hasOlder = focusId ? context.hasPreviousPage : messages.hasNextPage;
  const all = useMemo(
    () =>
      [
        ...new Map(
          (focusId
            ? context.data?.pages.flatMap((page) => page.messages)
            : messages.data?.pages.flat()
          )?.map((message) => [message.id, message]) ?? [],
        ).values(),
      ].sort((a, b) => a.sequence - b.sequence),
    [messages.data, context.data, focusId],
  );
  const items = useMemo(
    () =>
      root
        ? [root, ...all.filter((row) => row.id !== root.id)]
        : rootsOnly
          ? all.filter((row) => !row.thread_root_id || row.id === focusId)
          : all,
    [root, all, rootsOnly, focusId],
  );
  // server vraci i odpovedi mimo hlavni proud, ty nesmime precist za uzivatele
  const unreadDiscussion =
    rootsOnly && !focusId ? all.find((row) => (row.thread_unread_count ?? 0) > 0) : undefined;
  const newest = all.at(-1)?.sequence ?? 0;
  const stream = useRef<HTMLElement>(null);
  const pinned = useRef(true);
  const viewport = useRef({ height: 0, width: 0, content: 0 });
  const reading = useRef<Position | null>(null);
  const anchor = useRef<Position | null>(null);
  const opened = useRef<string | null>(null);
  const latest = useRef(0);
  const [atEnd, setAtEnd] = useState(false);
  const [newBelow, setNewBelow] = useState(0);
  const [boundary, setBoundary] = useState<string>();
  const [entry] = useState(() => ({
    count: conversation.unread_count ?? 0,
    through: conversation.latest_sequence ?? 0,
  }));
  const openingCount = threadId ? (root?.thread_unread_count ?? 0) : entry.count;
  const initialItems =
    !openingCount || boundary
      ? []
      : threadId
        ? all.filter((row) => row.id !== threadId)
        : entry.through
          ? all.filter((row) => row.sequence <= entry.through)
          : all;
  const unreadId =
    openingCount > 0 && !boundary ? firstUnread(initialItems, openingCount, user?.id) : undefined;
  const candidate =
    rootsOnly && unreadId
      ? initialItems.find((row) => row.id === unreadId)?.thread_root_id || unreadId
      : unreadId;
  const onlyReplies = rootsOnly && !items.length && !!all.length;
  const needsOlder =
    !messages.isFetchNextPageError &&
    !focusId &&
    messages.hasNextPage &&
    ((onlyReplies && (messages.data?.pages.length ?? 0) < 4) ||
      (!positions.has(key) &&
        !boundary &&
        openingCount > 0 &&
        !candidate &&
        opened.current === null));
  const sync = useCallback(() => {
    const element = stream.current;
    if (!element?.clientHeight) return;
    viewport.current = {
      width: element.clientWidth,
      height: element.clientHeight,
      content: element.scrollHeight,
    };
    pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 36;
    reading.current = pinned.current ? null : capture(element, false);
    setAtEnd(pinned.current);
    if (pinned.current) setNewBelow(0);
  }, []);
  const showLatest = useCallback(() => {
    pinned.current = true;
    anchor.current = null;
    positions.delete(key);
    if (stream.current) stream.current.scrollTop = stream.current.scrollHeight;
    setAtEnd(true);
    setNewBelow(0);
  }, [positions, key]);
  const jump = useCallback(
    (messageId: string) => {
      const element = stream.current;
      const target = element && locate(element, messageId);
      if (!target || !element) return false;
      element.scrollTop += distance(target, element) - element.clientHeight / 3;
      highlight(target);
      target.focus({ preventScroll: true });
      sync();
      return true;
    },
    [sync],
  );

  useLayoutEffect(() => {
    const element = stream.current;
    if (!element) return;
    return () => {
      if (!focusId && opened.current === "" && element.clientHeight)
        positions.set(key, capture(element, pinned.current));
    };
  }, [focusId, positions, key]);

  useLayoutEffect(() => {
    const element = stream.current;
    if (
      !element ||
      !active ||
      !element.clientHeight ||
      !items.length ||
      needsOlder ||
      (!all.length && threadId)
    )
      return;
    const initial = opened.current !== focusId;
    if (initial) {
      opened.current = focusId;
      const saved = positions.get(key);
      if (focusId) {
        jump(focusId);
      } else {
        const unread = boundary ?? candidate;
        if (unread && !boundary) setBoundary(unread);
        const target = unread && locate(element, unread);
        if (saved && !saved.atEnd) restore(element, saved);
        else if (target) element.scrollTop += distance(target, element) - 32;
        else element.scrollTop = element.scrollHeight;
      }
    } else if (anchor.current && !loadingOlder) {
      restore(element, anchor.current);
      anchor.current = null;
    } else if (!focusId) {
      if (pinned.current && !anchor.current) element.scrollTop = element.scrollHeight;
      if (newest > latest.current && latest.current) {
        const arrived = items.filter(
          (item) => item.sequence > latest.current && item.sent_by !== user?.id,
        );
        if (!pinned.current && arrived.length) setNewBelow((count) => count + arrived.length);
        for (const row of arrived.slice(-3)) {
          const node = locate(element, row.id);
          if (node)
            playMotion(
              node,
              [
                { opacity: 0.65, translate: "0 var(--bod-space-1)" },
                { opacity: 1, translate: "0 0" },
              ],
              "control",
            );
        }
      }
    }
    latest.current = newest;
    if (!anchor.current) sync();
  }, [
    active,
    all.length,
    items,
    focusId,
    positions,
    key,
    candidate,
    boundary,
    jump,
    loadingOlder,
    newest,
    sync,
    user?.id,
    threadId,
    needsOlder,
  ]);

  useEffect(() => {
    if (active && needsOlder && !messages.isFetching && !messages.isFetchNextPageError)
      void messages.fetchNextPage();
  }, [
    active,
    needsOlder,
    messages.isFetching,
    messages.isFetchNextPageError,
    messages.fetchNextPage,
  ]);

  useLayoutEffect(() => {
    const element = stream.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (!element.clientHeight || !active || opened.current === null || anchor.current) return;
      // pri nacteni priloh zustane na miste ctena zprava nebo konec konverzace
      if (pinned.current && !focusId) element.scrollTop = element.scrollHeight;
      else if (reading.current) restore(element, reading.current);
      sync();
    });
    observer.observe(element);
    const content = element.firstElementChild;
    if (content) observer.observe(content);
    return () => observer.disconnect();
  }, [active, focusId, sync]);
  function loadOlder() {
    if (!hasOlder || (focusId ? context.isFetching : messages.isFetching)) return;
    if (stream.current) anchor.current = capture(stream.current, false);
    pinned.current = false;
    if (focusId) void context.fetchPreviousPage();
    else void messages.fetchNextPage();
  }
  function onScroll() {
    if (!active || !stream.current?.clientHeight || needsOlder) return;
    if (
      (!focusId && !anchor.current && viewport.current.content !== stream.current.scrollHeight) ||
      viewport.current.height !== stream.current.clientHeight ||
      viewport.current.width !== stream.current.clientWidth
    )
      return;
    const element = stream.current;
    const scrollingUp = reading.current ? element.scrollTop < reading.current.top : !anchor.current;
    sync();
    if (anchor.current) anchor.current = capture(element, false);
    else if (
      scrollingUp &&
      !pinned.current &&
      element.scrollTop < 120 &&
      !(focusId ? context.isFetchPreviousPageError : messages.isFetchNextPageError)
    )
      loadOlder();
  }
  return {
    messages,
    context,
    items,
    newest,
    stream,
    atEnd,
    onScroll,
    showLatest,
    loadOlder,
    hasOlder,
    loadingOlder,
    jump,
    newBelow,
    boundary: focusId ? undefined : (boundary ?? candidate),
    needsOlder,
    unreadDiscussion,
  };
}
