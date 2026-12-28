import type {
  ChangeRead,
  StreamChangesApiV1CommunicationChangesStreamGetData,
} from "@bod/api-client";
import type { ReactNode } from "react";

import { changesApiV1CommunicationChangesGet } from "@bod/api-client/sdk.gen";
import { zChangePage, zChangeRead } from "@bod/api-client/zod.gen";
import {
  apiClient,
  apiData,
  useAuthStore,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { recipientDirectoryKey } from "@bod/school";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useState } from "react";

import { messageConversation } from "../../messages/api";

const changePageSize = 100;

async function readChanges(after: number | "now", signal: AbortSignal) {
  const query = after === "now" ? { after } : { after, limit: changePageSize };
  return zChangePage.parse(
    apiData(await changesApiV1CommunicationChangesGet({ client: apiClient, signal, query })),
  );
}

const Connection = createContext<"connecting" | "offline" | "polling" | "reconnecting" | "live">(
  "connecting",
);
const LiveUpdates = createContext(false);
export const useCommunicationLive = () => useContext(LiveUpdates);

export function CommunicationUpdates({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const client = useQueryClient();
  const user = useAuthUser();
  const session = useAuthStore((state) => state.sessionVersion);
  const userId = user?.id;
  const allowed = usePermissions()("communication.use") && !!userId;
  const cursorKey = useMemo(() => ["communication-feed", session, userId], [session, userId]);
  // kurzor musi predchazet prvnimu nacteni konverzaci, i kdyz je jeho hodnota nula
  const initial = useQuery<number, Error, boolean>({
    queryKey: cursorKey,
    enabled: allowed,
    staleTime: Infinity,
    retry: false,
    refetchInterval: (query) => (query.state.data === undefined ? 15_000 : false),
    queryFn: async ({ signal }) => {
      const page = await readChanges("now", signal);
      if (signal.aborted || useAuthStore.getState().sessionVersion !== session)
        throw new DOMException("Aborted", "AbortError");
      await client.invalidateQueries({ queryKey: ["communication"] });
      return page.next_cursor;
    },
    select: (cursor) => cursor >= 0,
  });
  const ready = initial.data === true;
  const [status, setStatus] = useState<
    "connecting" | "offline" | "polling" | "reconnecting" | "live"
  >(navigator.onLine ? "connecting" : "offline");
  useEffect(() => {
    if (!allowed || !ready || !userId) return;
    const saved = client.getQueryData<number>(cursorKey);
    if (saved === undefined) return;
    let active = true;
    let source: EventSource | null = null;
    const changesKey = [...cursorKey, "changes"];
    let retry: ReturnType<typeof setTimeout> | undefined;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    let generation = 0;
    let cursor = saved;
    const changed = new Set<string>();
    const reactions = new Set<string>();
    const memberships = new Set<string>();
    const files = new Set<string>();
    const current = () => active && useAuthStore.getState().sessionVersion === session;
    const flush = () => {
      clearTimeout(refresh);
      refresh = undefined;
      if (!current() || (!changed.size && !reactions.size)) return;
      const conversations = new Set(changed);
      const messages = new Set([...changed, ...reactions]);
      changed.clear();
      reactions.clear();
      const members = new Set(memberships);
      const attachments = new Set(files);
      memberships.clear();
      files.clear();
      void client.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey;
          const conversation = messageConversation(key);
          if (conversation) return messages.has(conversation);
          if (!conversations.size) return false;
          if (key[0] === "attachments" && key[1] === "/api/v1/media/links")
            return attachments.has(String((key[2] as { source_id?: string })?.source_id));
          if (key[0] !== "communication") return false;
          if (
            members.size &&
            (key[1] === "reference-preview" || key[1] === "assignment-post-preview")
          )
            return conversations.has(
              String((key[2] as { conversation_id: string }).conversation_id),
            );
          if (key[1] === "reference-destinations") return members.size > 0;
          if (key[1] === "conversations-by-id")
            return Array.isArray(key[2]) && key[2].some((id) => conversations.has(id));
          if (key[1] === "conversation") return conversations.has(String(key[2]));
          if (key[1] === "channels" || key[1] === "teams") return members.size > 0;
          if (typeof key[1] === "string" && key[1].endsWith("/members"))
            return members.has(key[1].split("/").at(-2) ?? "");
          if (
            key[1] === "/api/v1/communication/conversations" ||
            key[1] === "/api/v1/communication/saved-messages"
          )
            return true;
          if (key[1] === "search") return !key[3] || conversations.has(String(key[3]));
          if (
            key[1] === "reference-cards" ||
            key[1] === "team-members" ||
            key[1] === "channel-permissions"
          )
            return members.size > 0;
          return false;
        },
      });
    };
    const accept = (change: ChangeRead) => {
      if (!current() || change.sequence <= cursor) return;
      cursor = change.sequence;
      client.setQueryData(cursorKey, cursor);
      if (change.event_type === "membership_removed" && change.target_user_id === userId) {
        void client.resetQueries({ queryKey: ["communication"] });
        return;
      }
      if (
        change.event_type === "membership_added" ||
        change.event_type === "membership_removed" ||
        change.event_type === "conversation_created"
      )
        memberships.add(change.conversation_id);
      if (change.event_type === "attachments_changed" && change.message_id)
        files.add(change.message_id);
      if (change.event_type === "reaction_changed") reactions.add(change.conversation_id);
      else changed.add(change.conversation_id);
      if (!refresh) refresh = setTimeout(flush, 150);
    };
    const stop = () => {
      flush();
      generation++;
      void client.cancelQueries({ queryKey: changesKey });
      source?.close();
      source = null;
      clearTimeout(retry);
      clearTimeout(refresh);
      refresh = undefined;
      if (current()) setStatus(navigator.onLine ? "connecting" : "offline");
    };
    const synchronize = async () => {
      stop();
      if (!current() || !navigator.onLine || document.visibilityState === "hidden") return;
      const epoch = generation;
      try {
        // zmena prijata behem nacitani snimku musi vyvolat nove cteni i u prvniho dotazu
        const snapshot = client.getQueryCache().findAll({
          queryKey: ["communication"],
          type: "active",
          fetchStatus: "fetching",
          predicate: (query) => query.state.data === undefined,
        });
        await Promise.allSettled(snapshot.map((query) => query.promise));
        if (!current() || epoch !== generation) return;
        // po obnoveni navazujeme na potvrzeny kurzor, nikoli na sekvenci zpravy
        for (;;) {
          const after = cursor;
          const page = await client.fetchQuery({
            queryKey: [...changesKey, after],
            queryFn: ({ signal }) => readChanges(after, signal),
            staleTime: 0,
            gcTime: 0,
            retry: false,
            networkMode: "always",
          });
          if (!current() || epoch !== generation) return;
          const previous = cursor;
          for (const change of page.changes) accept(change);
          if (page.next_cursor < cursor || (page.changes.length > 0 && cursor <= previous))
            throw new Error();
          cursor = page.next_cursor;
          client.setQueryData(cursorKey, cursor);
          if (page.changes.length < changePageSize) break;
        }
        if (!current() || epoch !== generation) return;
        flush();
        if (typeof EventSource === "undefined") {
          setStatus("polling");
          retry = setTimeout(() => {
            void synchronize();
          }, 15000);
          return;
        }
        const url = apiClient.buildUrl({
          url: "/api/v1/communication/changes/stream",
          query: { after: cursor },
        } satisfies StreamChangesApiV1CommunicationChangesStreamGetData);
        const stream = new EventSource(url, {
          withCredentials: true,
        });
        source = stream;
        stream.onopen = () => {
          if (current() && epoch === generation) setStatus("live");
        };
        stream.addEventListener("change", (event) => {
          if (!current() || epoch !== generation) return;
          try {
            accept(zChangeRead.parse(JSON.parse((event as MessageEvent<string>).data)));
          } catch {
            stop();
            setStatus("reconnecting");
            retry = setTimeout(() => {
              void synchronize();
            }, 15000);
          }
        });
        stream.addEventListener("access_revoked", () => {
          if (!current() || epoch !== generation) return;
          stop();
          if (current()) {
            void client.resetQueries({ queryKey: ["communication"] });
            void client.resetQueries({
              queryKey: recipientDirectoryKey("communication", session),
            });
          }
        });
        stream.onerror = () => {
          if (!current() || epoch !== generation) return;
          stop();
          setStatus(navigator.onLine ? "reconnecting" : "offline");
          retry = setTimeout(() => {
            void synchronize();
          }, 15000);
        };
      } catch {
        if (current() && epoch === generation) {
          setStatus(navigator.onLine ? "reconnecting" : "offline");
          retry = setTimeout(() => {
            void synchronize();
          }, 15000);
        }
      }
    };
    const visibility = () => {
      if (document.visibilityState === "hidden") stop();
      else void synchronize();
    };
    void synchronize();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("online", visibility);
    window.addEventListener("offline", stop);
    return () => {
      stop();
      active = false;
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("online", visibility);
      window.removeEventListener("offline", stop);
    };
  }, [client, session, userId, allowed, ready, cursorKey]);
  if (allowed && !initial.isFetched && initial.isLoading) return fallback;
  const connection = ready ? status : navigator.onLine ? "polling" : "offline";
  return (
    <Connection.Provider value={connection}>
      <LiveUpdates.Provider value={connection === "live"}>{children}</LiveUpdates.Provider>
    </Connection.Provider>
  );
}

export function ConnectionNotice() {
  const { t } = useTranslation("communication");
  const status = useContext(Connection);
  return status === "live" || status === "connecting" ? null : (
    <div role="status" data-status={status} className="communication-notice">
      {t(
        status === "offline"
          ? "chat.offline"
          : status === "polling"
            ? "chat.polling"
            : "chat.reconnecting",
      )}
    </div>
  );
}
