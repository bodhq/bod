import type { MessageView } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/communication/i18n";
import { ChatSession } from "@modules/communication/messages/components/ChatSession";
import { MessageItem } from "@modules/communication/messages/components/MessageItem";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

const original = apiClient.getConfig().baseUrl;
const scroll = HTMLElement.prototype.scrollIntoView;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  HTMLElement.prototype.scrollIntoView = scroll;
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
});

const message: MessageView = {
  id: "original",
  conversation_id: "club",
  sent_by: "viewer",
  sequence: 1,
  body: "Ahoj @eva",
  created_at: "2026-09-10T09:00:00Z",
  revision: "first",
  mention_user_ids: ["eva"],
  content: [
    { type: "text", text: "Ahoj " },
    { type: "mention", user_id: "eva" },
  ],
};
const eva = {
  id: "eva",
  handle: "eva",
  name: "Eva Bílá",
  display_label: "Eva Bílá",
  can_start_dm: true,
};

function setup() {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore
    .getState()
    .setSessionUser({ id: "viewer", permissions: ["communication.use"] } as User);
  const writes: Request[] = [];
  const send = vi.fn(async () => Response.json({}));
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method === "GET") return Response.json([]);
    writes.push(req.clone());
    return send();
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const editLast = createRef<() => void>();
  const composer = createRef<HTMLTextAreaElement>();
  const tree = (row: MessageView, own = true, canWrite = true) => (
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <ChatSession>
          <ul>
            <MessageItem
              message={row}
              own={own}
              canWrite={canWrite}
              editLast={editLast}
              composer={composer}
              people={new Map([[eva.id, eva]])}
            />
          </ul>
          <textarea ref={composer} />
        </ChatSession>
      </ConfirmProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(tree(message));
  act(() => editLast.current?.());
  const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Upravit zprávu" });
  return {
    field,
    writes,
    send,
    composer,
    update: (...args: Parameters<typeof tree>) => rerender(tree(...args)),
  };
}

it("preserves mentions and the reviewed revision when a message changes mid-edit", async () => {
  const { field, update, writes, composer } = setup();
  expect(field.value).toContain("Eva Bílá");
  const body = field.value + "!";
  fireEvent.change(field, { target: { value: body } });
  update({ ...message, revision: "newer" });
  for (const props of [{ shiftKey: true }, { isComposing: true }])
    fireEvent.keyDown(field, { key: "Enter", ...props });
  expect(writes).toHaveLength(0);
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => expect(composer.current).toHaveFocus());
  expect(new URL(mustExist(writes[0]).url).pathname).toBe(
    "/api/v1/communication/messages/original/edit",
  );
  expect(await mustExist(writes[0]).json()).toMatchObject({
    body,
    expected_revision: "first",
    content: [...mustExist(message.content), { type: "text", text: "!" }],
  });
});

it("retains a failed edit until explicitly discarded", async () => {
  const { field, writes, send, composer } = setup();
  send.mockResolvedValueOnce(new Response(null, { status: 409 }));
  fireEvent.change(field, { target: { value: "Oprava" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => expect(send).toHaveBeenCalledOnce());
  await waitFor(() => expect(field).toBeEnabled());
  expect(field).toHaveValue("Oprava");
  fireEvent.keyDown(field, { key: "Escape" });
  expect(composer.current).toHaveFocus();
  expect(writes).toHaveLength(1);
});

it.each([
  "revoked",
  "deleted",
  "other author",
  "different message",
])("drops a pending edit when the message becomes unavailable (%s)", (mode) => {
  const { field, update, writes } = setup();
  fireEvent.change(field, { target: { value: "Soukromá oprava" } });
  update(
    {
      ...message,
      id: mode === "different message" ? "another" : message.id,
      deleted_at: mode === "deleted" ? message.created_at : null,
    },
    mode !== "other author",
    mode !== "revoked",
  );
  expect(screen.queryByDisplayValue("Soukromá oprava")).toBeNull();
  expect(writes).toHaveLength(0);
});
