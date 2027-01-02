import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/communication/i18n";
import {
  ChatSession,
  emptyDraft,
  useChatSession,
} from "@modules/communication/messages/components/ChatSession";
import { Composer } from "@modules/communication/messages/components/Composer";
import {
  Outbox,
  PendingMessage,
  useOutbox,
} from "@modules/communication/messages/components/Outbox";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
});

const item = { kind: "reference", source_type: "school_forms", source_id: "poll" } as const;

function setup() {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.getState().setSessionUser({ id: "me", permissions: ["communication.use"] } as User);
  const open = vi.fn();
  const previews: unknown[] = [];
  const sent: Record<string, unknown>[] = [];
  const preview = vi.fn((index: number) =>
    Response.json({
      confirmation_available: true,
      preview_revision: "revision-" + index,
    }),
  );
  const send = vi.fn(() => Response.json({ id: "sent", conversation_id: "chat", sent_by: "me" }));
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/messages/preview")) {
      previews.push(await req.json());
      return preview(previews.length);
    }
    if (path.endsWith("/chat/messages") && req.method === "POST") {
      sent.push(await req.json());
      return send();
    }
    return new Response(null, { status: 404 });
  });
  function Editor() {
    const input = useRef<HTMLTextAreaElement>(null);
    const drop = useRef<HTMLDivElement>(null);
    const session = useChatSession();
    const pending = useOutbox().pending.chat;
    return (
      <div ref={drop}>
        <button
          type="button"
          onClick={() =>
            session.setDraft("chat", {
              ...emptyDraft,
              body: "Hlasování",
              records: [{ title: "Výběr", item }],
              reply: { id: "original", body: "Výlet", sent_by: "eva" },
            })
          }
        >
          Připravit
        </button>
        {pending && <PendingMessage item={pending} canSend chat />}
        <Composer
          conversationId="chat"
          threadId=""
          channel={false}
          input={input}
          people={new Map()}
          allowEveryone={false}
          enabled
          afterSubmit={vi.fn()}
          dropTarget={drop}
          onOpenOriginal={open}
          editLast={{ current: null }}
        />
      </div>
    );
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <ChatSession>
          <Outbox>
            <Editor />
          </Outbox>
        </ChatSession>
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText("Připravit"));
  return { sent, previews, open, preview, send };
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

it("detaches a reference and cancels a reply without losing text or requesting a preview", async () => {
  const { sent, previews, open } = setup();
  click("Zobrazit původní zprávu");
  expect(open).toHaveBeenCalledWith("original");
  click("Odebrat Výběr");
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
  click("Odeslat");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(previews).toEqual([]);
  expect(sent[0]).toMatchObject({ body: "Hlasování", reply_to_id: null });
  expect(sent[0]).not.toHaveProperty("attachments");
});

it("restores the complete draft after a denied attachment preview without sending", async () => {
  const { sent, previews, preview } = setup();
  preview.mockReturnValueOnce(Response.json({ confirmation_available: false }));
  click("Odeslat");
  fireEvent.click(await screen.findByRole("button", { name: "Vrátit do editoru" }));
  expect(previews).toEqual([{ attachments: [item], reply_to_id: "original" }]);
  expect(sent).toEqual([]);
  expect(screen.getByRole("textbox")).toHaveValue("Hlasování");
  expect(screen.getByText("Výběr")).toBeVisible();
  expect(screen.getByRole("button", { name: "Zrušit odpověď" })).toBeVisible();
});

it("requires a fresh preview and explicit approval before replacing a stale command", async () => {
  const { sent, previews, send } = setup();
  send.mockReturnValueOnce(
    Response.json({ error: { reason: "message_preview_stale" } }, { status: 409 }),
  );
  click("Odeslat");
  const confirm = "Potvrdit změny a odeslat";
  await screen.findByRole("button", { name: confirm });
  expect(sent).toHaveLength(1);
  expect(previews).toHaveLength(2);
  click("Obnovit náhled");
  await waitFor(() => expect(previews).toHaveLength(3));
  fireEvent.click(await screen.findByRole("button", { name: confirm }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent).toMatchObject(
    [1, 3].map((id) => ({
      expected_preview_revision: "revision-" + id,
      attachments: [item],
      reply_to_id: "original",
    })),
  );
  expect(mustExist(sent[0]).command_id).not.toEqual(mustExist(sent[1]).command_id);
});
