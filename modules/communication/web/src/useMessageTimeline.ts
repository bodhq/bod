import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useMessages } from "./api";
import { messageApi } from "./messages/api";

export function useMessageTimeline(id: string, threadId = "", pinnedOnly = false, focusId = "") {
  const messages = useMessages(id, threadId, pinnedOnly, !focusId);
  const context = useQuery({
    queryKey: ["communication", "message-context", focusId],
    queryFn: ({ signal }) => messageApi.context(focusId, signal),
    enabled: !!focusId,
  });
  const stream = useRef<HTMLElement>(null);
  const pinned = useRef(true);
  const anchor = useRef<{ height: number; top: number } | null>(null);
  const viewport = useRef<{ width: number; height: number } | null>(null);
  const [atEnd, setAtEnd] = useState(true);
  const items = useMemo(
    () =>
      [
        ...new Map(
          (focusId ? context.data?.messages : messages.data?.pages.flat())?.map((message) => [
            message.id,
            message,
          ]) ?? [],
        ).values(),
      ].sort((a, b) => a.sequence - b.sequence),
    [messages.data, context.data, focusId],
  );
  const newest = items.at(-1)?.sequence ?? 0;

  useLayoutEffect(() => {
    if (!items.length) return;
    const element = stream.current;
    if (!element) return;
    if (focusId) {
      const target = element.querySelector<HTMLElement>(`#message-${CSS.escape(focusId)}`);
      if (target)
        element.scrollTop +=
          target.getBoundingClientRect().top -
          element.getBoundingClientRect().top -
          element.clientHeight / 3;
      pinned.current = false;
    } else if (anchor.current && !messages.isFetchingNextPage) {
      element.scrollTop = anchor.current.top + element.scrollHeight - anchor.current.height;
      anchor.current = null;
    } else if (pinned.current && !anchor.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [items, messages.isFetchingNextPage, focusId]);

  useEffect(() => {
    const element = stream.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      viewport.current = { width: element.clientWidth, height: element.clientHeight };
      if (pinned.current && !anchor.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const onScroll = useCallback(() => {
    const element = stream.current;
    if (!element) return;
    // zmena rozmeru neni uzivatelovo rozhodnuti prestat sledovat konec historie
    if (
      !viewport.current ||
      viewport.current.width !== element.clientWidth ||
      viewport.current.height !== element.clientHeight
    )
      return;
    pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
    setAtEnd(pinned.current);
  }, []);

  function showLatest() {
    pinned.current = true;
    anchor.current = null;
    if (stream.current) stream.current.scrollTop = stream.current.scrollHeight;
    setAtEnd(true);
  }

  async function loadOlder() {
    if (focusId || messages.isFetching || !messages.hasNextPage) return;
    const element = stream.current;
    if (element) anchor.current = { height: element.scrollHeight, top: element.scrollTop };
    pinned.current = false;
    await messages.fetchNextPage();
  }

  return { messages, context, items, newest, stream, atEnd, onScroll, showLatest, loadOlder };
}
