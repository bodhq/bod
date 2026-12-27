import type { GroupMention, MessageView, ReferenceItem } from "@bod/api-client";

import { useAuthUser, useQueryValue, useUnsavedChanges } from "@bod/core";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

export type Mention = { start: number; end: number } & (
  | { id: string; group?: never }
  | { group: GroupMention; id?: never }
);

export type DraftRecord = { item: ReferenceItem; title: string };

export type Draft = {
  records?: DraftRecord[];
  body: string;
  files: File[];
  reply?: Pick<
    MessageView,
    "id" | "body" | "sent_by" | "kind" | "event_code" | "system_event_pristine"
  >;
  mentions: Mention[];
  mentionAll?: boolean;
};

export type Position = { id: string; offset: number; top: number; atEnd: boolean };

export type SearchResultOrigin = {
  saved?: false;
  path: string;
  message: string;
  term: string;
  dates: { from: string; to: string };
  attachments: "all" | "with" | "without";
  expanded: boolean;
  offset: number;
};

type Preferences = { pinned: boolean; muted: boolean };
export const emptyDraft: Draft = { body: "", files: [], mentions: [] };
const defaults: Preferences = { pinned: false, muted: false };

function createSession(user: string, composeFor: string) {
  const key = `bod.chat.preferences.${user}`;
  const preferences = new Map<string, Preferences>();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (saved && typeof saved === "object")
      for (const [id, value] of Object.entries(saved)) {
        if (value && typeof value === "object")
          preferences.set(id, { pinned: value.pinned === true, muted: value.muted === true });
      }
  } catch {
    /* soukromy rezim nemusi zpristupnit uloziste */
  }
  const drafts = new Map<string, Draft>();
  const deferred = new Map<string, Draft>();
  let draftRevision = 0;
  const positions = new Map<string, Position>();
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    positions,
    composeFor,
    lastResult: undefined as
      | SearchResultOrigin
      | { saved: true; path: string; message: string; term: string; visible: number }
      | undefined,
    pins: () =>
      [...preferences]
        .filter(([, value]) => value.pinned)
        .map(([id]) => id)
        .join(","),
    panelClosed: true,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dirty: () => drafts.size > 0 || deferred.size > 0,
    draftRevision: () => draftRevision,
    draftKeys: () => [...new Set([...drafts.keys(), ...deferred.keys()])].join(","),
    deferred: (id: string) => deferred.get(id),
    restoreAfterSubmit(id: string) {
      const next = deferred.get(id);
      deferred.delete(id);
      this.setDraft(id, next ?? emptyDraft);
    },
    restore(id: string, next: Draft) {
      const current = drafts.get(id);
      if (current) deferred.set(id, current);
      else deferred.delete(id);
      this.composeFor = id;
      this.setDraft(id, next);
    },
    draft: (id: string) => drafts.get(id) ?? emptyDraft,
    setDraft: (id: string, draft: Draft) => {
      if (
        !draft.body &&
        !draft.reply &&
        !draft.files.length &&
        !draft.records?.length &&
        !draft.mentionAll
      )
        drafts.delete(id);
      else drafts.set(id, draft);
      draftRevision++;
      emit();
    },
    preferences: (id: string) => preferences.get(id) ?? defaults,
    toggle: (id: string, name: keyof Preferences) => {
      const current = preferences.get(id) ?? defaults;
      const next = { ...current, [name]: !current[name] };
      if (!next.muted && !next.pinned) preferences.delete(id);
      else preferences.set(id, next);
      try {
        localStorage.setItem(key, JSON.stringify(Object.fromEntries(preferences)));
      } catch {
        /* volba zustane dostupna po dobu relace */
      }
      emit();
    },
  };
}

const Context = createContext<ReturnType<typeof createSession> | null>(null);

export function ChatSession({ children }: { children: ReactNode }) {
  const user = useAuthUser();
  const [conversation] = useQueryValue("conversation");
  const [compose, setCompose] = useQueryValue("compose");
  const [session] = useState(() =>
    createSession(user?.id ?? "", compose === "1" ? conversation : ""),
  );
  useEffect(() => {
    if (compose) setCompose("", {}, { replace: true });
  }, [compose, setCompose]);
  useUnsavedChanges(useSyncExternalStore(session.subscribe, session.dirty), {
    preserveQuery: true,
  });
  return <Context.Provider value={session}>{children}</Context.Provider>;
}

export function useChatSession() {
  const session = useContext(Context);
  if (!session) throw new Error("ChatSession required");
  return session;
}

export function useChatDraft(key: string) {
  const session = useChatSession();
  const draft = useSyncExternalStore(session.subscribe, () => session.draft(key));
  const deferred = useSyncExternalStore(session.subscribe, () => session.deferred(key));
  return { draft, deferred, update: (value: Draft) => session.setDraft(key, value) };
}

export function useChatPreferences(id: string) {
  const session = useChatSession();
  return useSyncExternalStore(session.subscribe, () => session.preferences(id));
}
