import type { ChangeRead } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/communication/i18n";
import {
  CommunicationUpdates,
  ConnectionNotice,
  useCommunicationLive,
} from "@modules/communication/realtime/components/CommunicationUpdates";
import { recipientDirectoryKey } from "@modules/school/people/hooks/useRecipientDirectory";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
const id = crypto.randomUUID();
const chat = crypto.randomUUID();
const message = crypto.randomUUID();
const messages = ["communication", "messages", chat];
const other = ["communication", "messages", "other"];
const streams: Stream[] = [];

class Stream extends EventTarget {
  close = vi.fn();
  onopen?: () => void;
  onerror?: () => void;
  constructor(
    readonly url: string,
    readonly options: EventSourceInit,
  ) {
    super();
    streams.push(this);
  }
  emit(change: ChangeRead) {
    this.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(change) }));
  }
}

function change(sequence: number, event_type: ChangeRead["event_type"]): ChangeRead {
  return {
    actor_id: null,
    target_user_id: id,
    message_id: message,
    conversation_id: chat,
    created_at: "2026-09-10T10:00:00Z",
    sequence,
    event_type,
  };
}

function Status() {
  const live = useCommunicationLive();
  return (
    <>
      <span>{live ? "live" : "waiting"}</span>
      <ConnectionNotice />
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
  useAuthStore.setState({ user: null });
  streams.length = 0;
});

function feed(changes: ChangeRead[] = [], stream = true) {
  const client = new QueryClient();
  const after: string[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({ user: { id, permissions: ["communication.use"] } as User });
  vi.stubGlobal("EventSource", stream ? Stream : undefined);
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (url.pathname !== "/api/v1/communication/changes")
      return new Response(null, { status: 404 });
    const cursor = mustExist(url.searchParams.get("after"));
    after.push(cursor);
    const page =
      cursor === "now"
        ? []
        : changes.filter((item) => item.sequence > Number(cursor)).slice(0, 100);
    return Response.json({
      changes: page,
      next_cursor: page.at(-1)?.sequence ?? (Number(cursor) || 0),
    });
  });
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <CommunicationUpdates fallback="loading">
        <Status />
      </CommunicationUpdates>
    </QueryClientProvider>,
  );
  return { client, after, unmount };
}

async function connect() {
  await waitFor(() => expect(streams).toHaveLength(1));
  const stream = mustExist(streams[0]);
  act(() => stream.onopen?.());
  expect(screen.getByText("live")).toBeVisible();
  return stream;
}

it("catches up from cursor zero before opening a credentialed stream and resumes after disconnect", async () => {
  const { after, unmount } = feed(
    Array.from({ length: 101 }, (_, i) => change(i + 1, "message_created")),
  );
  const first = await connect();
  expect(after).toEqual(["now", "0", "100"]);
  expect(new URL(first.url).searchParams.get("after")).toBe("101");
  expect(first.options.withCredentials).toBe(true);
  act(() => {
    first.emit(change(105, "message_created"));
    first.onerror?.();
    first.emit(change(110, "message_created"));
  });
  expect(first.close).toHaveBeenCalledOnce();
  expect(screen.getByRole("status")).toHaveAttribute("data-status", "reconnecting");
  act(() => {
    window.dispatchEvent(new Event("online"));
  });
  await waitFor(() => expect(streams).toHaveLength(2));
  expect(after.at(-1)).toBe("105");
  unmount();
  expect(mustExist(streams[1]).close).toHaveBeenCalledOnce();
});

it("refreshes only the relevant cache entries for reactions, memberships and attachments", async () => {
  const { client } = feed();
  const stream = await connect();
  const teams = ["communication", "teams"];
  const files = ["attachments", "/api/v1/media/links", { source_id: message }];
  const detail = ["communication", "conversation", chat];
  const members = ["communication", "/api/v1/communication/conversations/" + chat + "/members"];
  const keys = [messages, other, detail, teams, files, members];
  for (const key of keys) client.setQueryData(key, "cached");
  const stale = () => keys.filter((key) => client.getQueryState(key)?.isInvalidated);
  act(() => {
    stream.emit(change(1, "reaction_changed"));
    stream.emit(change(1, "membership_added"));
  });
  await waitFor(() => expect(stale()).toEqual([messages]));
  act(() => {
    stream.emit(change(2, "membership_added"));
    stream.emit(change(3, "attachments_changed"));
  });
  await waitFor(() => expect(stale()).toEqual([messages, detail, teams, files, members]));
});

it("clears conversations and recipient lookups on revocation and ignores late events", async () => {
  const { client } = feed();
  const stream = await connect();
  const directory = recipientDirectoryKey("communication", useAuthStore.getState().sessionVersion);
  client.setQueryData(directory, ["Eva"]);
  client.setQueryData(messages, ["private"]);
  act(() => {
    stream.dispatchEvent(new Event("access_revoked"));
  });
  expect(client.getQueryData(directory)).toBeUndefined();
  expect(client.getQueryData(messages)).toBeUndefined();
  expect(stream.close).toHaveBeenCalledOnce();
  act(() => stream.onopen?.());
  expect(screen.queryByText("live")).toBeNull();
});

it("drops cached messages immediately when the viewer loses membership", async () => {
  const { client } = feed();
  const stream = await connect();
  client.setQueryData(messages, ["private"]);
  act(() => stream.emit(change(1, "membership_removed")));
  expect(client.getQueryData(messages)).toBeUndefined();
});

it("falls back to polling when EventSource is unavailable", async () => {
  const { after } = feed([], false);
  expect(await screen.findByRole("status")).toHaveAttribute("data-status", "polling");
  expect(after).toEqual(["now", "0"]);
});

it("disconnects on malformed event data", async () => {
  feed();
  const stream = await connect();
  act(() => {
    stream.dispatchEvent(new MessageEvent("change", { data: "{" }));
  });
  expect(stream.close).toHaveBeenCalledOnce();
  expect(screen.getByRole("status")).toHaveAttribute("data-status", "reconnecting");
});
