import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { mediaAccept, mediaImageAccept } from "@core/media/upload";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/communication/i18n";
import { ChatSession } from "@modules/communication/messages/components/ChatSession";
import { Composer } from "@modules/communication/messages/components/Composer";
import {
  draftKey,
  Outbox,
  PendingMessage,
  useOutbox,
} from "@modules/communication/messages/components/Outbox";
import { sendLimits } from "@modules/communication/messages/limits";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { chooseOption, openActions, render } from "../../render";

vi.mock("@modules/school/people/hooks/useRosterGroups", async (original) => ({
  ...(await original<typeof import("@modules/school/people/hooks/useRosterGroups")>()),
  useRosterGroups: () => [{ kind: "group", course: {}, name: "2.A", id: "group-a" }],
}));

const original = apiClient.getConfig().baseUrl;
const jana = {
  id: "jana",
  name: "Jana Nová",
  username: "novaj",
  display_label: "Jana",
  handle: "novaj",
  can_start_dm: true,
};
const people = new Map([[jana.id, jana]]);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
});

function chat(thread = "", channel = false, uploads = false) {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.getState().setSessionUser({
    id: "me",
    permissions: uploads ? ["communication.use", "media.upload"] : ["communication.use"],
  } as User);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const cacheKey = (root: string) => ["communication", "messages", "chat", root, false];
  for (const root of new Set(["", thread]))
    client.setQueryData(cacheKey(root), { pages: [[{ id: "old" }]], pageParams: [null] });
  const send = vi.fn(async () =>
    Response.json({
      id: "new",
      conversation_id: "chat",
      sent_by: "me",
      thread_root_id: thread || null,
    }),
  );
  const audience = vi.fn(() => Response.json({ addressable: 4, audience_revision: "approved" }));
  const bodies: unknown[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.url.endsWith("/mentions/preview")) return audience();
    if (
      req.method !== "POST" ||
      new URL(req.url).pathname !== "/api/v1/communication/conversations/chat/messages"
    )
      return new Response(null, { status: 404 });
    bodies.push(await req.json());
    return send();
  });
  const edit = vi.fn();
  const posted = vi.fn();
  function Editor({ root, enabled }: { root: string; enabled: boolean }) {
    const input = useRef<HTMLTextAreaElement>(null);
    const drop = useRef<HTMLDivElement>(null);
    const item = useOutbox().pending[draftKey("chat", root)];
    return (
      <div ref={drop} data-testid="drop">
        {item && <PendingMessage item={item} canSend={enabled} chat={!channel} />}
        <Composer
          conversationId="chat"
          threadId={root}
          channel={channel}
          input={input}
          people={people}
          allowEveryone={channel}
          enabled={enabled}
          afterSubmit={posted}
          dropTarget={drop}
          onOpenOriginal={vi.fn()}
          editLast={{ current: edit }}
        />
      </div>
    );
  }
  const tree = (root: string, enabled: boolean) => (
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <ChatSession>
          <Outbox>
            <Editor root={root} enabled={enabled} />
          </Outbox>
        </ChatSession>
      </ConfirmProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(tree(thread, true));
  const input = screen.getByRole("textbox");
  return {
    input,
    send,
    posted,
    edit,
    bodies,
    audience,
    type: (value: string) => fireEvent.change(input, { target: { value } }),
    switchTo: (root: string, enabled = true) => rerender(tree(root, enabled)),
    cache: (root: string) => client.getQueryData(cacheKey(root)),
  };
}

it.each([
  ["", false, "Odeslat"],
  ["", true, "Zveřejnit v kanálu"],
  ["root", true, "Odeslat do vlákna"],
] as const)("sends to the right destination via %s %s %s", async (thread, channel, name) => {
  const editor = chat(thread, channel);
  const button = screen.getByRole("button", { name });
  expect(button).toBeDisabled();
  editor.type("Ahoj @novaj!");
  fireEvent.click(button);
  await waitFor(() =>
    expect(editor.cache(thread)).toMatchObject({ pages: [[{ id: "new" }, { id: "old" }]] }),
  );
  expect(editor.cache("")).toEqual(editor.cache(thread));
  expect(editor.bodies).toMatchObject([
    {
      body: "Ahoj @novaj!",
      mention_user_ids: ["jana"],
      reply_to_id: thread || null,
      content: [
        { type: "text", text: "Ahoj " },
        { type: "mention", user_id: "jana" },
        { type: "text", text: "!" },
      ],
    },
  ]);
  expect(editor.input).toHaveValue("");
  expect(editor.posted).toHaveBeenCalledOnce();
});

it("keeps the editor within the API limit when inserting a mention into a full message", () => {
  const editor = chat();
  const full = "x".repeat(sendLimits.body);
  editor.type(full);
  expect(editor.input).toHaveAttribute("maxlength", String(sendLimits.body));
  expect(screen.getByText("Zbývá znaků: 0")).toBeVisible();
  fireEvent.click(
    screen.getByLabelText("Zmínit účastníka", { selector: ".communication-mention" }),
  );
  expect(editor.input).toHaveValue(full);
  expect(editor.bodies).toEqual([]);
});

it("retains a draft exceeding the structured content limit without posting", () => {
  const editor = chat();
  const text = "@novaj ".repeat(sendLimits.content + 1);
  editor.type(text);
  fireEvent.click(screen.getByRole("button", { name: "Odeslat" }));
  expect(screen.getByText(/příliš mnoho samostatných zmínek/)).toBeVisible();
  expect(editor.input).toHaveValue(text);
  expect(editor.bodies).toEqual([]);
});

it("keeps a failed message and a newer draft separate across edits", async () => {
  const editor = chat();
  editor.send.mockResolvedValueOnce(Response.json({ detail: "invalid" }, { status: 422 }));
  editor.type("První");
  fireEvent.click(screen.getByRole("button", { name: "Odeslat" }));
  await screen.findByRole("button", { name: "Vrátit do editoru" });
  editor.type("Druhá");
  fireEvent.click(screen.getByRole("button", { name: "Odložit koncept a opravit zprávu" }));
  expect(editor.input).toHaveValue("První");
  fireEvent.click(screen.getByRole("button", { name: "Přepnout koncept" }));
  expect(editor.input).toHaveValue("Druhá");
  fireEvent.click(screen.getByRole("button", { name: "Odeslat" }));
  await waitFor(() => expect(editor.bodies).toHaveLength(2));
  expect(editor.input).toHaveValue("První");
});

it("keeps the original command on retry and prevents retry after losing access", async () => {
  const editor = chat();
  editor.send.mockResolvedValueOnce(Response.json({ detail: "invalid" }, { status: 422 }));
  editor.type("Kontrola");
  fireEvent.click(screen.getByRole("button", { name: "Odeslat" }));
  const retry = await screen.findByRole("button", { name: "Zkusit znovu" });
  editor.switchTo("", false);
  expect(retry).toBeDisabled();
  editor.switchTo("");
  fireEvent.click(retry);
  await waitFor(() => expect(editor.bodies).toHaveLength(2));
  expect(editor.bodies[1]).toEqual(editor.bodies[0]);
});

it("keeps drafts per thread and accepts a keyboard mention without dispatching", () => {
  const editor = chat();
  fireEvent.keyDown(editor.input, { key: "ArrowUp" });
  expect(editor.edit).toHaveBeenCalledOnce();
  editor.type("@jan");
  fireEvent.keyDown(editor.input, { key: "Tab" });
  expect(editor.input).toHaveValue("@Jana Nová ");
  editor.switchTo("root");
  expect(editor.input).toHaveValue("");
  editor.type("Vlákno");
  editor.switchTo("");
  expect(editor.input).toHaveValue("@Jana Nová ");
  expect(editor.posted).not.toHaveBeenCalled();
});

it("selects everyone without posting, allows removal and sends only on explicit confirmation", async () => {
  const editor = chat("", true);
  editor.type("Zítra @vsi");
  fireEvent.keyDown(editor.input, { key: "Enter" });
  expect(editor.input).toHaveValue("Zítra ");
  expect(editor.bodies).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Zrušit upozornění celé skupiny" }));
  expect(editor.input).toHaveFocus();
  expect(screen.queryByText("Upozornit všechny ve skupině")).toBeNull();
  editor.type("Zítra @everyone");
  fireEvent.keyDown(editor.input, { key: "Tab" });
  for (const props of [{ shiftKey: true }, { isComposing: true }])
    fireEvent.keyDown(editor.input, { key: "Enter", ...props });
  expect(editor.posted).not.toHaveBeenCalled();
  fireEvent.keyDown(editor.input, { key: "Enter" });
  await waitFor(() => expect(editor.bodies).toMatchObject([{ mention_all: true }]));
});

it("keeps an unknown mention literal in a private message and closes suggestions on escape", async () => {
  const editor = chat();
  editor.type("@jan");
  fireEvent.keyDown(editor.input, { key: "Escape" });
  expect(editor.input).toHaveValue("@jan");
  editor.type("@everyone");
  expect(screen.getByText(/Tento text nikoho neoznačí/)).toBeVisible();
  fireEvent.keyDown(editor.input, { key: "Enter" });
  await waitFor(() =>
    expect(editor.bodies).toMatchObject([
      { body: "@everyone", mention_all: false, mention_user_ids: [] },
    ]),
  );
});

it.each([
  true,
  false,
])("handles dropped files according to upload permission %s", async (uploads) => {
  chat("", false, uploads);
  const target = screen.getByTestId("drop");
  const file = new File(["text"], "ukol.pdf", { type: "application/pdf" });
  const dataTransfer = { types: ["Files"], files: [file], dropEffect: "" };
  fireEvent.dragOver(target, { dataTransfer });
  expect(dataTransfer.dropEffect).toBe(uploads ? "copy" : "none");
  if (uploads) {
    expect(target.dataset.drop).toBe("true");
    fireEvent.dragLeave(target);
    expect(target.dataset.drop).toBeUndefined();
    fireEvent.dragOver(target, { dataTransfer });
  }
  fireEvent.drop(target, { dataTransfer });
  expect(target.dataset.drop).toBeUndefined();
  const send = screen.getByRole("button", { name: "Odeslat" });
  if (uploads) {
    expect(await screen.findByText(file.name)).toBeVisible();
    expect(send).toBeEnabled();
  } else {
    expect(screen.queryByText(file.name)).toBeNull();
    expect(send).toBeDisabled();
  }
});

it.each([
  "matching",
  "foreign",
  "unavailable",
])("handles a lost send response with a %s receipt", async (mode) => {
  const editor = chat();
  const post = globalThis.fetch;
  const receipts: string[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method === "POST") return post(req);
    const id = mustExist(new URL(req.url).pathname.split("/").pop());
    receipts.push(id);
    return mode === "unavailable"
      ? new Response(null, { status: 503 })
      : Response.json({
          command_id: mode === "matching" ? id : "other",
          namespace: "core",
          status: "committed",
        });
  });
  editor.send.mockResolvedValueOnce(new Response(null, { status: 504 }));
  editor.type("Doručení");
  fireEvent.click(screen.getByRole("button", { name: "Odeslat" }));
  await waitFor(() => expect(receipts).toHaveLength(1));
  expect(editor.bodies).toMatchObject([{ command_id: receipts[0] }]);
  if (mode === "matching") {
    await waitFor(() => expect(screen.queryByText("Doručení")).toBeNull());
    expect(editor.send).toHaveBeenCalledOnce();
    return;
  }
  const retry = await screen.findByRole("button", { name: "Zkusit znovu" });
  expect(screen.queryByRole("button", { name: "Vrátit do editoru" })).toBeNull();
  fireEvent.click(retry);
  await waitFor(() => expect(editor.bodies).toHaveLength(2));
  expect(editor.bodies[1]).toEqual(editor.bodies[0]);
});

it("resumes a partial upload without sending duplicate files or changing the upload key", async () => {
  const editor = chat("", false, true);
  const post = globalThis.fetch;
  const uploads: (string | null)[][] = [];
  const previews: unknown[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.url.endsWith("/media/uploads")) {
      uploads.push([req.headers.get("X-Filename"), req.headers.get("X-Command-Id")]);
      return uploads.length === 2
        ? new Response(null, { status: 503 })
        : Response.json({ id: "file-" + uploads.length }, { status: 201 });
    }
    if (req.url.endsWith("/messages/preview")) {
      previews.push(await req.json());
      return Response.json({ confirmation_available: true, preview_revision: "approved" });
    }
    return post(req);
  });
  const files = ["a.pdf", "b.pdf"].map(
    (name) => new File(["text"], name, { type: "application/pdf" }),
  );
  fireEvent.drop(screen.getByTestId("drop"), { dataTransfer: { types: ["Files"], files } });
  await screen.findByText("b.pdf");
  fireEvent.click(screen.getByRole("button", { name: "Odeslat" }));
  const retry = await screen.findByRole("button", { name: "Zkusit znovu" });
  expect(editor.send).not.toHaveBeenCalled();
  expect(previews).toEqual([]);
  fireEvent.click(retry);
  await waitFor(() => expect(editor.send).toHaveBeenCalledOnce());
  expect(uploads.map(([name]) => name)).toEqual(["a.pdf", "b.pdf", "b.pdf"]);
  expect(mustExist(uploads[1])[1]).toBeTruthy();
  expect(uploads[2]).toEqual(uploads[1]);
  const attachments = ["file-1", "file-3"].map((file_id) => ({ kind: "file", file_id }));
  expect(previews).toEqual([{ attachments, reply_to_id: null }]);
  expect(editor.bodies).toMatchObject([{ attachments, expected_preview_revision: "approved" }]);
});

it.each(["Ahoj", "Ahoj "])("inserts a mention after %j with a single space", async (prefix) => {
  const editor = chat();
  editor.type(prefix);
  fireEvent.click(screen.getByRole("button", { name: "Zmínit účastníka" }));
  expect(editor.input).toHaveValue("Ahoj @");
  const option = screen.getByRole("button", { name: /Jana/ });
  fireEvent.mouseDown(option);
  fireEvent.click(option);
  expect(editor.input).toHaveValue("Ahoj @Jana Nová ");
  fireEvent.click(screen.getByRole("button", { name: "Odeslat" }));
  await waitFor(() => expect(editor.bodies).toMatchObject([{ mention_user_ids: ["jana"] }]));
});

it("accepts a pasted file once and lets the author remove it before sending", async () => {
  const editor = chat("", false, true);
  const file = new File(["text"], "skola.pdf", { type: "application/pdf" });
  const clipboardData = { files: [file] };
  editor.type("Plán");
  fireEvent.paste(editor.input, { clipboardData });
  fireEvent.paste(editor.input, { clipboardData });
  expect(screen.getAllByText(file.name)).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: /Odebrat.*skola.pdf/ }));
  expect(screen.queryByText(file.name)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Odeslat" }));
  await waitFor(() => expect(editor.bodies).toHaveLength(1));
  expect(editor.bodies[0]).not.toHaveProperty("attachments");
});

it("navigates mention choices without sending or enabling an accidental group mention", async () => {
  const editor = chat("", true);
  editor.type("@");
  const list = mustExist(
    document.getElementById(mustExist(editor.input.getAttribute("aria-controls"))),
  );
  for (const button of list.querySelectorAll("button")) button.scrollIntoView = vi.fn();
  for (const key of ["ArrowUp", "ArrowDown", "Tab"]) fireEvent.keyDown(editor.input, { key });
  expect(editor.input).toHaveValue("@Jana Nová ");
  expect(editor.bodies).toEqual([]);
  fireEvent.keyDown(editor.input, { key: "Enter" });
  await waitFor(() =>
    expect(editor.bodies).toMatchObject([{ mention_all: false, mention_user_ids: ["jana"] }]),
  );
});

it("reports excess files and keeps the accepted attachments and existing draft", () => {
  const editor = chat("", false, true);
  editor.type("Podklady");
  const target = screen.getByTestId("drop");
  const files = Array.from(
    { length: sendLimits.attachments + 1 },
    (_, index) => new File(["text"], index + ".pdf", { type: "application/pdf" }),
  );
  const dataTransfer = { types: ["Files"], files, dropEffect: "" };
  fireEvent.dragOver(target, { dataTransfer });
  fireEvent(target, new MouseEvent("dragleave", { relatedTarget: editor.input }));
  expect(target.dataset.drop).toBe("true");
  fireEvent.drop(target, { dataTransfer });
  expect(screen.getByRole("alert")).toHaveTextContent(String(sendLimits.attachments));
  fireEvent.click(screen.getByRole("button", { name: "Zrušit" }));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("0.pdf")).toBeVisible();
  expect(screen.queryByText(sendLimits.attachments + ".pdf")).toBeNull();
  expect(editor.input).toHaveValue("Podklady");
  expect(editor.bodies).toEqual([]);
});

function addItem(label: string) {
  const panel = openActions(screen.getByRole("button", { name: "Přidat ke zprávě" }));
  fireEvent.click(within(panel).getByText(label));
}

it("resets the photo filter before browsing generic files again", () => {
  const editor = chat("", false, true);
  editor.type("Přílohy");
  const field = mustExist(document.querySelector<HTMLInputElement>('input[type="file"]'));
  const browse = vi.spyOn(field, "click").mockImplementation(() => {});
  addItem("Přiložit fotku");
  expect(field.accept).toBe(mediaImageAccept);
  addItem("Přiložit soubory");
  expect(field.accept).toBe(mediaAccept);
  expect(browse).toHaveBeenCalledTimes(2);
  expect(editor.input).toHaveValue("Přílohy");
  expect(editor.bodies).toEqual([]);
});

it.each([0, 4])("allows a group mention only after previewing %i recipients", async (count) => {
  const editor = chat("", true);
  editor.audience.mockImplementationOnce(() =>
    Response.json({
      addressable: count,
      audience_revision: "first",
    }),
  );
  editor.type("Pro");
  addItem("Zmínit skupinu");
  const dialog = within(await screen.findByRole("dialog"));
  await chooseOption(dialog.getByRole("combobox"), "2.A");
  await dialog.findByText("Počet příjemců " + count);
  const insert = dialog.getByRole("button", { name: "Zmínit skupinu" });
  if (!count) {
    expect(insert).toBeDisabled();
    expect(editor.input).toHaveValue("Pro");
    expect(editor.bodies).toEqual([]);
    return;
  }
  fireEvent.click(insert);
  await waitFor(() => expect(editor.audience).toHaveBeenCalledTimes(2));
  expect(editor.input).toHaveValue("Pro @2.A ");
  const send = screen.getByRole("button", { name: "Zveřejnit v kanálu" });
  await waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  await waitFor(() =>
    expect(editor.bodies).toMatchObject([
      {
        expected_audience_revision: "approved",
        mention_all: false,
      },
    ]),
  );
});

it.each([
  { conversation_id: "other" },
  { sent_by: "another" },
  { thread_root_id: "different" },
  { id: "" },
])("never inserts a mismatched receipt into either history (%j)", async (patch) => {
  const editor = chat("root", true);
  editor.send.mockResolvedValueOnce(
    Response.json({
      id: "foreign",
      conversation_id: "chat",
      sent_by: "me",
      thread_root_id: "root",
      ...patch,
    }),
  );
  editor.type("Odpověď");
  fireEvent.click(screen.getByRole("button", { name: "Odeslat do vlákna" }));
  const retry = await screen.findByRole("button", { name: /Zkusit znovu/ });
  for (const key of ["", "root"])
    expect(editor.cache(key)).toMatchObject({ pages: [[{ id: "old" }]] });
  fireEvent.click(retry);
  await waitFor(() =>
    expect(editor.cache("root")).toMatchObject({ pages: [[{ id: "new" }, { id: "old" }]] }),
  );
  expect(editor.bodies).toEqual([editor.bodies[0], editor.bodies[0]]);
});
