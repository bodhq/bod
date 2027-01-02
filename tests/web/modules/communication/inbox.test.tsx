import type { MessageView } from "@bod/api-client";

import { useConversations, useConversationsById } from "@modules/communication/conversations/api";
import "@modules/communication/i18n";
import {
  MessageAcknowledgement,
  PendingNotices,
} from "@modules/communication/messages/components/Announcements";
import { ThreadInbox } from "@modules/communication/messages/components/ThreadInbox";
import { usePendingNotices } from "@modules/communication/messages/queries";
import { TeamSuccession } from "@modules/communication/teams/components/TeamSuccession";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { chooseOption, render } from "../../render";

const request = vi.hoisted(() => vi.fn());
vi.mock("@core/records/api", async (original) => ({
  ...(await original<typeof import("@core/records/api")>()),
  request,
}));
vi.mock("@core/auth/hooks/usePermissions", () => ({ usePermissions: () => () => true }));
vi.mock("@core/records/hooks/useRecordOptions", () => ({
  useRecordOptions: () => ({
    rows: [
      { id: "old", username: "Anna" },
      { id: "new", username: "Petr" },
    ],
  }),
}));

function view(element: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  request.mockReset();
});
it("opens the selected thread in its original conversation", async () => {
  request.mockResolvedValue({
    items: [
      {
        channel_name: "Matematika",
        root_id: "root",
        conversation_id: "chat",
        last_activity: "2026-10-12T10:00:00Z",
        unread_count: 2,
      },
    ],
    next_cursor: null,
  });
  const open = vi.fn();
  view(<ThreadInbox open={open} />);
  fireEvent.click(screen.getByLabelText("Moje vlákna"));
  const thread = await screen.findByText("Matematika");
  expect(screen.getByRole("status", { name: "Nepřečtené odpovědi: 2" }).textContent).toBe("2");
  fireEvent.click(thread);
  expect(open).toHaveBeenCalledWith("chat", "root");
  expect(request).toHaveBeenCalledWith(
    "GET",
    "/api/v1/communication/threads",
    expect.objectContaining({ query: { scope: "all", limit: 30 } }),
  );
});
it("keeps the thread filter mounted when the result set changes", async () => {
  request.mockResolvedValue({ items: [], next_cursor: null });
  view(<ThreadInbox open={vi.fn()} />);
  fireEvent.click(screen.getByLabelText("Moje vlákna"));
  await screen.findByText("V tomto výběru nejsou žádná vlákna");
  const filters = screen.getByRole("radiogroup");
  expect(filters.getAttribute("data-variant")).toBe("filter");
  fireEvent.click(screen.getByRole("radio", { name: "Sledovaná" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      "GET",
      "/api/v1/communication/threads",
      expect.objectContaining({ query: { scope: "following", limit: 30 } }),
    ),
  );
  expect(screen.getByRole("radiogroup")).toBe(filters);
});
it("shows server totals even when one recipient is loaded", async () => {
  request.mockResolvedValue({
    total: 71,
    confirmed: 17,
    items: [{ display_label: "Eva", user_id: "student", confirmed_at: null }],
  });
  view(<MessageAcknowledgement own message={{ id: "notice" } as MessageView} people={new Map()} />);
  fireEvent.click(screen.getByLabelText("Přehled potvrzení"));
  expect(await screen.findByText("Potvrzeno 17 z 71")).toBeVisible();
  expect(request).toHaveBeenCalledWith(
    "GET",
    "/api/v1/communication/messages/notice/acknowledgements/recipients",
    expect.objectContaining({ query: { offset: 0, limit: 50 } }),
  );
});
it("transfers only the selected team and refreshes the impact", async () => {
  request
    .mockResolvedValueOnce([
      { team_id: "team", revision: "revision", name: "Sport", candidates: ["new"] },
    ])
    .mockResolvedValueOnce({})
    .mockResolvedValue([]);
  view(<TeamSuccession />);
  fireEvent.click(screen.getByLabelText("Předání týmů"));
  await chooseOption(await screen.findByRole("combobox", { name: /Odcházející/ }), "Anna");
  await chooseOption(await screen.findByRole("combobox", { name: /Nový vlastník/ }), "Petr");
  fireEvent.click(screen.getByText("Předat tým uživateli Petr"));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      "POST",
      "/api/v1/communication/teams/team/succession/old",
      expect.objectContaining({
        body: expect.objectContaining({
          user_id: "new",
          expected_revision: "revision",
          history_access: "since_join",
          operation: "transfer",
        }),
      }),
    ),
  );
  expect(await screen.findByText("Žádný tým nezůstane bez vlastníka")).toBeVisible();
});

it("keeps chat results, unread chats and pins separate from team channels", async () => {
  request.mockResolvedValue([]);
  function Lists() {
    useConversations("Anna");
    useConversations("", true);
    useConversationsById(["id"], "chats");
    useConversationsById(["id"], "channels");
    useConversationsById(["id"]);
    return null;
  }
  view(<Lists />);
  await waitFor(() => {
    const queries = request.mock.calls.map(([, , options]) => options.query);
    expect(queries.map(({ scope }) => scope).sort()).toEqual([
      "all",
      "channels",
      "chats",
      "chats",
      "chats",
    ]);
    expect(queries).toContainEqual(expect.objectContaining({ scope: "chats", q: "Anna" }));
  });
});

it.each([
  42,
  Number.MAX_SAFE_INTEGER + 1,
])("keeps notices visible when paging with cursor %s", async (cursor) => {
  const row = {
    message_id: "id",
    title: "Výlet",
    created_at: "2026-09-10T09:00:00Z",
    conversation_id: "club",
  };
  request
    .mockResolvedValueOnce({ items: [row], next_before_sequence: cursor })
    .mockResolvedValueOnce({
      items: [{ ...row, message_id: "second", title: "Schůzka" }],
      next_before_sequence: null,
    });
  function Notices() {
    return <PendingNotices pending={usePendingNotices(true)} open={vi.fn()} />;
  }
  view(<Notices />);
  fireEvent.click(await screen.findByText("K potvrzení"));
  fireEvent.click(screen.getByText("Načíst další"));
  if (Number.isSafeInteger(cursor)) {
    expect(await screen.findByText("Schůzka")).toBeVisible();
    expect(request).toHaveBeenLastCalledWith(
      "GET",
      "/api/v1/communication/announcements/pending",
      expect.objectContaining({ query: expect.objectContaining({ before_sequence: cursor }) }),
    );
  } else {
    expect(await screen.findByText("Další záznamy se nepodařilo načíst.")).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(1);
  }
  expect(screen.getByText("Výlet")).toBeVisible();
});
