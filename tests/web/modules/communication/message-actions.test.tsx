import type { MessageView } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/communication/i18n";
import { ChatSession } from "@modules/communication/messages/components/ChatSession";
import { MessageItem } from "@modules/communication/messages/components/MessageItem";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { openActions } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
});

const message: MessageView = {
  id: "original",
  conversation_id: "club",
  sent_by: "eva",
  sequence: 1,
  body: "Dnes v šest",
  created_at: "2026-09-10T09:00:00Z",
  revision: "first",
};

function tools(own = false, overrides: Partial<MessageView> = {}) {
  useAuthStore.getState().setSessionUser({
    id: own ? "eva" : "staff",
    permissions: ["communication.use"],
  } as User);
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    if (new URL(req.url).pathname.endsWith("/history"))
      return Response.json([
        { id: "old", previous_body: "Dnes v pět", action: "edit", created_at: message.created_at },
      ]);
    if (req.method === "GET") return Response.json([]);
    writes.push(req.clone());
    return Response.json({});
  });
  const tree = (row: Partial<MessageView>, allowed = true) => (
    <ChatSession>
      <ul>
        <MessageItem
          message={{ ...message, ...row }}
          own={own}
          people={new Map()}
          canWrite={allowed}
          canModerate={allowed}
          canPin={allowed}
        />
      </ul>
    </ChatSession>
  );
  const view = mountWorkspace(tree(overrides));
  const menu = openActions(screen.getByRole("button", { name: "Akce zprávy" }));
  return {
    select: (label: string) => fireEvent.click(within(menu).getByText(label)),
    update: (row: Partial<MessageView>, allowed = true) => view.rerender(tree(row, allowed)),
    writes,
  };
}

it.each([
  ["Uložit zprávu", "save", true],
  ["Odebrat z uložených", "save", false],
  ["Připnout zprávu", "pin", true],
  ["Odepnout zprávu", "pin", false],
] as const)("sends %s only to the selected message", async (label, action, active) => {
  const { select, writes } = tools(false, { bookmarked: !active, pinned: !active });
  select(label);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(new RegExp("/messages/original/" + action + "$"));
  expect(await mustExist(writes[0]).json()).toMatchObject({ active });
});

it("moderates the reviewed revision even if the message changes", async () => {
  const { select, writes, update } = tools();
  select("Skrýt zprávu");
  const dialog = within(screen.getByRole("dialog"));
  const submit = dialog.getByRole("button", { name: "Skrýt zprávu" });
  expect(submit).toBeDisabled();
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "  Omyl  " } });
  update({ revision: "new" });
  fireEvent.click(submit);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/messages\/original\/hide$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    reason: "Omyl",
    expected_revision: "first",
  });
});

it.each(["target", "permission"])("discards a moderation draft after changing %s", (change) => {
  const { select, update } = tools();
  select("Skrýt zprávu");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Omyl" } });
  if (change === "target") update({ id: "other" });
  else {
    update({}, false);
    update({}, true);
  }
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("closes private message history when switching records", async () => {
  const { select, update } = tools(true);
  select("Historie zpráv");
  await screen.findByText("Dnes v pět");
  update({ id: "other" });
  expect(screen.queryByRole("dialog")).toBeNull();
});
