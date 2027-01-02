import type { ConversationView, MessageView } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { ChatSession } from "@modules/communication/messages/components/ChatSession";
import { useMessageTimeline } from "@modules/communication/messages/hooks/useMessageTimeline";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const history = vi.hoisted(() => ({
  data: { pages: [] as MessageView[][] },
  hasNextPage: false,
  fetchNextPage: vi.fn(),
}));
const context = vi.hoisted(() => ({
  data: { pages: [] as { messages: MessageView[] }[] },
  hasPreviousPage: true,
  fetchPreviousPage: vi.fn(),
}));
vi.mock("@modules/communication/conversations/api", () => ({ useMessages: () => history }));
vi.mock("@modules/communication/messages/api", () => ({ useMessageContext: () => context }));

function row(sequence: number, patch: Partial<MessageView> = {}) {
  return { id: String(sequence), sequence, sent_by: "jana", ...patch } as MessageView;
}

const observer = globalThis.ResizeObserver;
const hit = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
beforeEach(() => {
  useAuthStore.getState().setSessionUser({ id: "me", permissions: ["communication.use"] } as User);
  vi.stubGlobal("CSS", { ...globalThis.CSS, escape: (value: string) => value });
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => null });
  history.hasNextPage = false;
  history.data = { pages: [[row(4), row(3), row(2), row(1)]] };
});

afterEach(() => {
  cleanup();
  globalThis.ResizeObserver = observer;
  if (hit) Object.defineProperty(document, "elementFromPoint", hit);
  else Reflect.deleteProperty(document, "elementFromPoint");
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  useAuthStore.setState({ user: null });
});

function openTimeline(unread = 0, focus = "", roots = false, root?: MessageView) {
  const chat = { id: "room", unread_count: unread, latest_sequence: 4 } as ConversationView;
  let state: ReturnType<typeof useMessageTimeline>;
  let shift = 0;
  let resize = () => {};
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      resize = () => callback([], this);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  function Stream() {
    state = useMessageTimeline(chat, root?.id ?? "", focus, true, roots, root);
    return (
      <section
        data-testid="stream"
        onScroll={state.onScroll}
        ref={(node) => {
          state.stream.current = node;
          if (!node) return;
          Object.defineProperties(node, {
            clientHeight: { configurable: true, value: 300 },
            scrollHeight: { configurable: true, value: 1000 + shift },
          });
          for (const item of node.querySelectorAll<HTMLElement>("article")) {
            item.getBoundingClientRect = () =>
              new DOMRect(0, Number(item.dataset.message) * 100 + shift - node.scrollTop, 400, 100);
          }
        }}
      >
        {state.items.map(({ id }) => (
          <article key={id} tabIndex={-1} data-message={id}>
            {id}
          </article>
        ))}
      </section>
    );
  }
  const view = (show = true) => (
    <ConfirmProvider>
      <ChatSession>{show && <Stream />}</ChatSession>
    </ConfirmProvider>
  );
  const { rerender } = render(view());
  return {
    get current() {
      return state;
    },
    get stream() {
      return screen.getByTestId("stream");
    },
    refresh(offset = 0, show = true) {
      shift = offset;
      rerender(view(show));
    },
    resize: () => act(() => resize()),
  };
}

it("keeps the original unread marker and counts only incoming messages below the reader", () => {
  history.data = {
    pages: [[row(5), row(4, { sent_by: "me" }), row(3, { deleted_at: "deleted" }), row(2)]],
  };
  const chat = openTimeline(1);
  expect(chat.current.boundary).toBe("2");
  expect(chat.stream.scrollTop).toBe(168);
  history.data = { pages: [[row(7), row(6, { sent_by: "me" }), row(5)], ...history.data.pages] };
  chat.refresh();
  expect(chat.current.items.map((item) => item.sequence)).toEqual([2, 3, 4, 5, 6, 7]);
  expect(chat.current.newBelow).toBe(1);
  expect(chat.current.boundary).toBe("2");
  act(() => chat.current.showLatest());
  expect(chat.current.newBelow).toBe(0);
  expect(chat.current.atEnd).toBe(true);
  expect(chat.stream.scrollTop).toBe(chat.stream.scrollHeight);
});

it("preserves the visible message across pagination, attachment resize and reopening", () => {
  history.hasNextPage = true;
  const chat = openTimeline();
  chat.stream.scrollTop = 90;
  fireEvent.scroll(chat.stream);
  expect(history.fetchNextPage).toHaveBeenCalledOnce();
  history.data = { pages: [...history.data.pages, [row(0)]] };
  chat.refresh(100);
  expect(chat.stream.scrollTop).toBe(190);
  chat.refresh(140);
  chat.resize();
  expect(chat.stream.scrollTop).toBe(230);
  chat.refresh(140, false);
  chat.refresh(200);
  expect(chat.stream.scrollTop).toBe(290);
});

it("jumps to a search hit even inside a thread and pages the search context", () => {
  context.data = { pages: [{ messages: [row(3, { thread_root_id: "1" }), row(1)] }] };
  const chat = openTimeline(2, "3", true);
  expect(screen.getByText("3")).toHaveFocus();
  expect(screen.getByText("3")).toHaveAttribute("data-highlight", "true");
  expect(chat.stream.scrollTop).toBe(200);
  expect(chat.current.boundary).toBeUndefined();
  expect(chat.current.jump("unknown")).toBe(false);
  act(() => chat.current.loadOlder());
  expect(context.fetchPreviousPage).toHaveBeenCalledOnce();
  expect(history.fetchNextPage).not.toHaveBeenCalled();
});

it("fetches missing roots and keeps unread replies separate from the main stream", () => {
  history.hasNextPage = true;
  history.data = { pages: [[row(3, { thread_root_id: "1" })]] };
  const chat = openTimeline(1, "", true);
  expect(history.fetchNextPage).toHaveBeenCalledOnce();
  expect(chat.current.items).toHaveLength(0);
  history.data = { pages: [...history.data.pages, [row(1, { thread_unread_count: 1 })]] };
  chat.refresh();
  expect(chat.current.unreadDiscussion?.id).toBe("1");
  expect(chat.current.boundary).toBe("1");
  expect(chat.current.items.map((item) => item.id)).toEqual(["1"]);
});

it("pins the root once and starts at the first unread reply", () => {
  const chat = openTimeline(0, "", false, row(1, { thread_unread_count: 2 }));
  expect(chat.current.items.map((item) => item.id)).toEqual(["1", "2", "3", "4"]);
  expect(chat.current.boundary).toBe("3");
});
