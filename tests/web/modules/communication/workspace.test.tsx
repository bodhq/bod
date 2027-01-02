import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/communication/i18n";
import { CommunicationView } from "@modules/communication/workspace/views/CommunicationView";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
const scroll = HTMLElement.prototype.scrollIntoView;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  HTMLElement.prototype.scrollIntoView = scroll;
  history.replaceState(null, "", "/");
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: original });
});

const created_at = "2026-09-10T09:00:00Z";
const chats = ["Eva", "Adam"].map((id) => ({
  id,
  kind: "direct",
  title: id,
  created_at,
  created_by: "me",
  latest_sequence: 1,
  participants: [{ id, handle: id, name: id, display_label: id, can_start_dm: true }],
}));
const channel = {
  channel_id: "room",
  channel_name: "Historie",
  archived: false,
  team_id: "school",
  team_name: "Škola",
  can_write: false,
  can_manage: false,
  can_pin: false,
  can_moderate: false,
};

function open(
  selected = "",
  {
    embedded,
    listed,
    panel = "",
    root = {},
    replies = [],
    context,
  }: {
    context?: Record<string, unknown>;
    replies?: Record<string, unknown>[];
    root?: Record<string, unknown>;
    embedded?: typeof channel;
    listed?: Record<string, unknown>;
    panel?: string;
  } = {},
) {
  const query = new URLSearchParams({ conversation: selected, panel });
  if (context) query.set("message", "Eva-old");
  history.replaceState(null, "", "/app/communication?" + query);
  HTMLElement.prototype.scrollIntoView = vi.fn();
  useAuthStore.getState().setSessionUser({
    id: "me",
    username: "viewer",
    permissions: ["communication.use"],
  } as User);
  const writes: Request[] = [];
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    requests.push(path);
    if (path.endsWith("/messages/Eva-old/context")) return Response.json(context);
    if (path.endsWith("/shared")) return Response.json({ items: [], next_cursor: null });
    if (path.endsWith("/messages/Eva-old"))
      return Response.json({
        id: "Eva-old",
        conversation_id: "Eva",
        sent_by: "Eva",
        sequence: 1,
        body: "Začátek diskuse",
        created_at,
        ...root,
      });
    if (listed && path.endsWith("/teams")) return Response.json([{ id: "school", name: "Škola" }]);
    if (listed && path.endsWith("/school/channels"))
      return Response.json([
        {
          id: "room",
          name: "Historie",
          conversation_id: "Eva",
          team_id: "school",
          can_read: true,
          can_write: true,
          ...listed,
        },
      ]);
    if (path.endsWith("/changes")) return Response.json({ changes: [], next_cursor: 0 });
    if (path.endsWith("/conversations"))
      return Response.json(embedded ? [{ ...chats[0], kind: "group", channel: embedded }] : chats);
    const id = path.match(/conversations\/([^/]+)\/messages$/)?.[1];
    if (id) {
      if (new URL(req.url).searchParams.has("thread_message_id")) return Response.json(replies);
      const row = {
        id: id + "-old",
        conversation_id: id,
        sent_by: id,
        sequence: 1,
        body: "Pozdrav " + id,
        created_at,
      };
      if (req.method === "GET") return Response.json([row]);
      writes.push(req.clone());
      const body = await req.json();
      return Response.json({
        ...row,
        ...body,
        sent_by: "me",
        sequence: 2,
        id: "sent",
        thread_root_id: body.reply_to_id,
      });
    }
    return Response.json([]);
  });
  mountWorkspace(<CommunicationView />);
  return { writes, requests };
}

it("keeps the first chat draft separate and sends only the second message", async () => {
  const { writes } = open();
  fireEvent.click(await screen.findByText("Eva"));
  await screen.findByText("Pozdrav Eva");
  const input = () => screen.getByRole("textbox");
  fireEvent.change(input(), { target: { value: "Pro Evu" } });
  fireEvent.click(screen.getByText("Adam"));
  await screen.findByText("Pozdrav Adam");
  expect(input()).toHaveValue("");
  fireEvent.change(input(), { target: { value: "Pro Adama" } });
  fireEvent.click(screen.getByRole("button", { name: "Odeslat" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/conversations\/Adam\/messages$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({ body: "Pro Adama" });
  fireEvent.click(screen.getByText("Eva"));
  await screen.findByText("Pozdrav Eva");
  expect(input()).toHaveValue("Pro Evu");
});

it("does not fetch a missing conversation's messages", async () => {
  const { requests } = open("missing");
  await screen.findByText("Konverzace není dostupná");
  expect(requests.some((path) => path.includes("/missing/messages"))).toBe(false);
});

it.each([
  undefined,
  { id: "other" },
  { team_id: "other" },
  { can_read: false },
])("does not load channel messages without a matching readable entry (%j)", async (entry) => {
  const { requests } = open("Eva", { embedded: channel, listed: entry });
  await screen.findByText("Konverzace není dostupná");
  expect(requests.some((path) => path.includes("/Eva/messages"))).toBe(false);
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("honors read-only conversation permissions even with a writable directory entry", async () => {
  open("Eva", { embedded: channel, listed: {} });
  await screen.findByText("Pozdrav Eva");
  expect(screen.getByText("V tomto kanálu můžete zprávy pouze číst.")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("retains chat settings while switching between shared files and preferences", async () => {
  const { requests } = open("Eva", { panel: "settings" });
  const muted = () => screen.getByLabelText("Ztlumit zvýraznění");
  fireEvent.click(await screen.findByLabelText("Ztlumit zvýraznění"));
  expect(muted()).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "Sdílené soubory" }));
  await screen.findByText("Žádné sdílené položky");
  expect(requests.some((path) => path.endsWith("/Eva/shared"))).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: "Nastavení chatu" }));
  expect(muted()).toBeChecked();
  fireEvent.click(muted());
  expect(muted()).not.toBeChecked();
});

it.each([
  { archived: false, can_write: true, writable: true },
  { archived: false, can_write: false, writable: false },
  { archived: true, can_write: true, writable: false },
])("checks channel access before offering a post (%j)", async ({
  archived,
  can_write,
  writable,
}) => {
  open("Eva", { embedded: { ...channel, archived, can_write: true }, listed: { can_write } });
  await screen.findByText("Pozdrav Eva");
  if (!writable) {
    expect(screen.queryByRole("textbox")).toBeNull();
    return;
  }
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Pro školu" } });
  expect(screen.getByRole("button", { name: "Zveřejnit v kanálu" })).toBeEnabled();
});

it.each([
  { id: "different" },
  { conversation_id: "Adam" },
  { thread_root_id: "other-root" },
  {},
])("validates the original message before allowing a channel reply (%j)", async (root) => {
  const { writes } = open("Eva", { embedded: { ...channel, can_write: true }, listed: {}, root });
  await screen.findByText("Pozdrav Eva");
  fireEvent.click(screen.getByRole("button", { name: "Založit vlákno" }));
  if (Object.keys(root).length) {
    await screen.findByText("Vlákno nepatří do této konverzace.");
    expect(screen.queryByText("Začátek diskuse")).toBeNull();
    expect(screen.getByRole("button", { name: "Odeslat do vlákna" })).toBeDisabled();
    expect(writes).toEqual([]);
    return;
  }
  await screen.findByText("Začátek diskuse");
  const send = screen.getByRole("button", { name: "Odeslat do vlákna" });
  const reply = mustExist(mustExist(send.closest("aside")).querySelector("textarea"));
  fireEvent.change(reply, { target: { value: "Souhlasím" } });
  fireEvent.click(send);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toMatchObject({
    body: "Souhlasím",
    reply_to_id: "Eva-old",
  });
});

it("returns from files and preferences to the same draft with Escape", async () => {
  const { writes } = open("Eva");
  await screen.findByText("Pozdrav Eva");
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Rozepsáno" } });
  click("Skrýt seznam");
  click("Zobrazit seznam");
  click("Sdílené soubory");
  const empty = await screen.findByText("Žádné sdílené položky");
  fireEvent.keyDown(empty, { key: "Escape" });
  await waitFor(() =>
    expect(screen.queryByRole("complementary", { name: "Podrobnosti konverzace" })).toBeNull(),
  );
  click("Podrobnosti konverzace");
  fireEvent.click(await screen.findByRole("radio", { name: "Nastavení chatu" }));
  const pin = await screen.findByLabelText("Připnout chat");
  fireEvent.click(pin);
  expect(pin).toBeChecked();
  fireEvent.keyDown(pin, { key: "Escape" });
  expect(await screen.findByDisplayValue("Rozepsáno")).toBeVisible();
  expect(writes).toEqual([]);
});

it.each([
  ["Eva", "Eva-old", true],
  ["Adam", "Eva-old", false],
  ["Eva", "another", false],
] as const)("checks the conversation %s and root %s of replies", async (conversation_id, thread_root_id, valid) => {
  open("Eva", {
    embedded: { ...channel, can_write: true },
    listed: {},
    replies: [
      {
        id: "reply",
        body: "Obsah odpovědi",
        conversation_id,
        thread_root_id,
        sent_by: "Eva",
        sequence: 2,
        created_at,
      },
    ],
  });
  await screen.findByText("Pozdrav Eva");
  fireEvent.click(screen.getByRole("button", { name: "Založit vlákno" }));
  if (valid) {
    await screen.findByText("Začátek diskuse");
    expect(await screen.findByText("Obsah odpovědi")).toBeVisible();
  } else {
    await screen.findByText("Vlákno nepatří do této konverzace.");
    expect(screen.queryByText("Obsah odpovědi")).toBeNull();
    expect(screen.getByRole("button", { name: "Odeslat do vlákna" })).toBeDisabled();
  }
});

it.each([
  "ok",
  "different target",
  "missing",
  "mixed",
])("checks search context before jumping (%s)", async (mode) => {
  const row = {
    id: "Eva-old",
    conversation_id: "Eva",
    sequence: 1,
    body: "Hledaná zpráva",
    created_at,
    sent_by: "Eva",
  };
  const sibling = {
    ...row,
    id: "second",
    sequence: 2,
    body: "Další obsah",
    conversation_id: mode === "mixed" ? "Adam" : "Eva",
  };
  open("Eva", {
    context: {
      conversation_id: "Eva",
      message_id: mode === "different target" ? "second" : row.id,
      messages: mode === "missing" ? [sibling] : [row, sibling],
      has_more_before: false,
      has_more_after: false,
    },
  });
  if (mode === "ok") {
    expect(await screen.findByText(row.body)).toBeVisible();
    expect(screen.getByText(sibling.body)).toBeVisible();
  } else {
    await screen.findByText("Zpráva nepatří do této konverzace.");
    expect(screen.queryByText(sibling.body)).toBeNull();
  }
});
