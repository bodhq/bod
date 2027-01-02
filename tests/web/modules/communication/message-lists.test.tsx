import type { User } from "@core/auth/api";

import { zSearchMessagesApiV1CommunicationSearchMessagesGetQuery as searchQuery } from "@bod/api-client/zod.gen";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/communication/i18n";
import {
  ChatSession,
  emptyDraft,
  useChatSession,
} from "@modules/communication/messages/components/ChatSession";
import { DraftList } from "@modules/communication/messages/components/DraftList";
import { MessageFinder } from "@modules/communication/messages/components/MessageFinder";
import { Outbox } from "@modules/communication/messages/components/Outbox";
import { SavedMessages } from "@modules/communication/messages/components/SavedMessages";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { chatResult } from "../../fixtures/chat";
import { mustExist } from "../../must-exist";
import { render } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
});

function lists(drafts = false) {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore
    .getState()
    .setSessionUser({ id: "viewer", permissions: ["communication.use"] } as User);
  const pages: number[] = [];
  const writes: Request[] = [];
  const open = vi.fn();
  const saved_at = "2026-09-10T09:00:00Z";
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({});
    }
    if (url.pathname.endsWith("/saved-messages")) {
      const offset = Number(url.searchParams.get("offset"));
      pages.push(offset);
      const base = { conversation_id: "club", saved_at, created_at: saved_at };
      return Response.json(
        offset
          ? [{ ...base, id: "last", body: "Závěrečná schůzka" }]
          : Array.from({ length: 50 }, (_, i) => ({
              ...base,
              id: String(i),
              body: `Oznámení ${i}`,
            })),
      );
    }
    return Response.json(chatResult(url) ?? []);
  });
  function Drafts() {
    const session = useChatSession();
    const [query, search] = useState("");
    return (
      <>
        <button
          type="button"
          onClick={() => {
            session.setDraft("club:root", { ...emptyDraft, body: "Výlet" });
            session.setDraft("club:", { ...emptyDraft, files: [new File(["x"], "Plán.pdf")] });
          }}
        >
          Připravit
        </button>
        <input type="search" value={query} onChange={(event) => search(event.target.value)} />
        <DraftList search={query} selected="club" onResume={open} onClear={() => search("")} />
      </>
    );
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <ChatSession>
          <Outbox>{drafts ? <Drafts /> : <SavedMessages onClose={vi.fn()} onOpen={open} />}</Outbox>
        </ChatSession>
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return { open, pages, writes };
}

it("only fetches the next page on search and opens the original conversation at the match", async () => {
  const { open, pages } = lists();
  const input = await screen.findByRole("searchbox");
  expect(pages).toEqual([0]);
  expect(screen.queryByText("Oznámení 30")).toBeNull();
  fireEvent.change(input, { target: { value: "schuzka" } });
  fireEvent.click(await screen.findByText("Závěrečná schůzka"));
  expect(pages).toEqual([0, 50]);
  expect(open).toHaveBeenCalledWith("club", "last");
});

it("removes the bookmark on the filtered message without opening it", async () => {
  const { open, writes } = lists();
  fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "Oznámení 24" } });
  fireEvent.click(
    await screen.findByRole("button", { name: /Odebrat z uložených zpráv.*Čtenářský klub/ }),
  );
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/messages\/24\/save$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({ active: false });
  expect(open).not.toHaveBeenCalled();
});

it("distinguishes a thread draft from a file-only chat draft through filtering and reset", async () => {
  const { open } = lists(true);
  fireEvent.click(screen.getByText("Připravit"));
  const input = screen.getByRole("searchbox");
  fireEvent.change(input, { target: { value: "vylet" } });
  expect(screen.queryByText("Plán.pdf")).toBeNull();
  fireEvent.click(screen.getByText("Výlet"));
  expect(open).toHaveBeenCalledWith("club", "root");
  fireEvent.change(input, { target: { value: "xyz" } });
  fireEvent.click(screen.getByRole("button", { name: "Zrušit hledání" }));
  expect(input).toHaveValue("");
  fireEvent.change(input, { target: { value: "plan.pdf" } });
  fireEvent.click(screen.getByText("Plán.pdf"));
  expect(open).toHaveBeenLastCalledWith("club", "");
});

it("po návratu z detailu obnoví druhou stránku hledání i vybranou zprávu", async () => {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore
    .getState()
    .setSessionUser({ id: "viewer", permissions: ["communication.use"] } as User);
  const pages: number[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (!url.pathname.endsWith("/search/messages")) return Response.json(chatResult(url) ?? []);
    const offset = Number(url.searchParams.get("offset"));
    const limit = Number(url.searchParams.get("limit"));
    pages.push(offset);
    return Response.json(
      Array.from({ length: offset ? 1 : limit }, (_, i) => ({
        id: String(offset + i),
        conversation_id: "club",
        created_at: "2026-09-10T09:00:00Z",
        sender_name: "Eva",
        body: offset ? "Poslední výsledek" : "První stránka",
      })),
    );
  });
  function Search() {
    const [opened, setOpened] = useState(false);
    return opened ? (
      <button type="button" onClick={() => setOpened(false)}>
        Zpět
      </button>
    ) : (
      <MessageFinder scope="author:eva" onOpen={() => setOpened(true)} />
    );
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <ChatSession>
          <Search />
        </ChatSession>
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  expect(screen.getByRole<HTMLInputElement>("searchbox").maxLength).toBe(
    searchQuery.shape.q.unwrap().unwrap().maxLength,
  );
  fireEvent.click(await screen.findByText("Načíst další"));
  fireEvent.click(await screen.findByText("Poslední výsledek"));
  fireEvent.click(screen.getByText("Zpět"));
  expect(
    (await screen.findByText("Poslední výsledek")).closest("button")?.getAttribute("aria-pressed"),
  ).toBe("true");
  expect(pages).toEqual([0, searchQuery.parse({}).limit]);
});
