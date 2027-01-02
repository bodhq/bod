import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/communication/i18n";
import { ChatSession } from "@modules/communication/messages/components/ChatSession";
import { InvitePicker, PeoplePicker } from "@modules/communication/people/components/PeoplePicker";
import { PeopleDirectory } from "@modules/communication/people/views/PeopleDirectory";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseOption } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
  history.replaceState(null, "", "/");
});

function contact(id: string, name: string) {
  return {
    id,
    name,
    display_label: name,
    handle: "@" + id,
    purpose: "communication",
    identity_type: "account",
    is_active: true,
    can_start_dm: true,
  };
}

const anna = contact("anna", "Anna Černá");
const adam = contact("adam", "Adam Malý");
const me = contact("me", "Já");
const chat = { id: "recent", kind: "direct", participants: [me, anna] };

function setup(recent: object[] = [chat], receipt = {}, allowed = true) {
  history.replaceState(null, "", "/app/communication");
  useAuthStore.setState({
    user: {
      id: "me",
      active_role: "student",
      permissions: allowed ? ["communication.use"] : ["profile.self.read"],
    } as User,
  });
  const calls: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    calls.push(req.clone());
    if (req.method === "POST") return Response.json({ id: "created", kind: "direct", ...receipt });
    const path = new URL(req.url).pathname;
    if (path.endsWith("/recipient-directory"))
      return Response.json([
        me,
        anna,
        adam,
        { ...contact("inactive", "Dana"), is_active: false },
        { ...contact("locked", "Petr"), can_start_dm: false },
      ]);
    if (path.endsWith("/conversations")) return Response.json(recent);
    return Response.json([]);
  });
  return calls;
}

function Directory() {
  const [search, setSearch] = useState("");
  return (
    <ChatSession>
      <PeopleDirectory search={search} onSearch={setSearch} />
    </ChatSession>
  );
}

const posts = (calls: Request[]) => calls.filter((req) => req.method === "POST");
const selected = () => new URLSearchParams(location.search).get("conversation");
it("reuses a recent direct conversation without exposing disabled, self or restricted contacts", async () => {
  const calls = setup();
  mountWorkspace(<Directory />);
  await screen.findByText("Nedávné kontakty");
  expect(screen.getAllByRole("button", { name: /^Napsat:/ })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: /^Napsat: Anna/ }));
  await waitFor(() => expect(selected()).toBe("recent"));
  expect(posts(calls)).toHaveLength(0);
});

it("clears a failed search and uses Enter for the only match after composition", async () => {
  const calls = setup();
  mountWorkspace(<Directory />);
  await screen.findByText("Nedávné kontakty");
  const input = screen.getByRole("searchbox");
  fireEvent.change(input, { target: { value: "Nikdo" } });
  fireEvent.click(screen.getByRole("button", { name: "Zrušit hledání" }));
  expect(input).toHaveValue("");
  fireEvent.change(input, { target: { value: "maly" } });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(posts(calls)).toHaveLength(0);
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(selected()).toBe("created"));
  expect(posts(calls)).toHaveLength(1);
  expect(await mustExist(posts(calls)[0]).json()).toMatchObject({
    kind: "direct",
    member_ids: ["adam"],
  });
});

it("does not reuse a conversation between two other accounts", async () => {
  const calls = setup([{ ...chat, participants: [anna, adam] }]);
  mountWorkspace(<Directory />);
  fireEvent.click(await screen.findByRole("button", { name: /^Napsat: Anna/ }));
  await waitFor(() => expect(selected()).toBe("created"));
  expect(posts(calls)).toHaveLength(1);
});

it("does not load contacts without communication access", () => {
  const calls = setup([], {}, false);
  mountWorkspace(<Directory />);
  expect(screen.getByText(/Nemáte přístup k adresáři/)).toBeVisible();
  expect(calls).toHaveLength(0);
});

function Picker() {
  const [value, set] = useState<string[]>([]);
  return (
    <PeoplePicker
      people={[{ ...anna, tags: ["class"] }, adam, me]}
      limit={2}
      filters={[{ id: "class", label: "Třída A" }]}
      value={value}
      onChange={set}
    />
  );
}

const checkbox = (name: RegExp) => screen.getByRole("checkbox", { name });
it("preserves selected people across filters, review and bulk removal", async () => {
  setup();
  mountWorkspace(<Picker />);
  expect(checkbox(/Vybrat vše/)).toBeDisabled();
  fireEvent.click(checkbox(/Adam/));
  await chooseOption(screen.getByRole("combobox"), "Třída A");
  expect(screen.getByText("Vybráno mimo filtr (1)")).toBeVisible();
  fireEvent.click(checkbox(/Vybrat vše/));
  fireEvent.click(screen.getByRole("button", { name: /Jen vybraní/ }));
  expect(checkbox(/Anna/)).toBeChecked();
  expect(checkbox(/Adam/)).toBeChecked();
  fireEvent.click(checkbox(/Vybrat vše/));
  expect(checkbox(/Adam/)).not.toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: /Zpět k lidem/ }));
  fireEvent.click(checkbox(/Anna/));
  fireEvent.click(screen.getByRole("button", { name: /Zrušit výběr/ }));
  expect(checkbox(/Anna/)).not.toBeChecked();
});

it("excludes existing members and inactive accounts from invitations", async () => {
  setup();
  const change = vi.fn();
  mountWorkspace(<InvitePicker exclude={["me", "adam"]} value={[]} onChange={change} />);
  fireEvent.click(await screen.findByRole("checkbox", { name: /Anna/ }));
  expect(screen.queryByRole("checkbox", { name: /Adam|Dana/ })).toBeNull();
  expect(change).toHaveBeenCalledWith(["anna"]);
});

it.each([
  { id: "" },
  { kind: "group" },
  { participants: [me, adam] },
])("does not navigate on a mismatched direct chat response %#", async (receipt) => {
  setup([], receipt);
  mountWorkspace(<Directory />);
  fireEvent.click(await screen.findByRole("button", { name: /^Napsat: Anna/ }));
  await screen.findByRole("alert");
  expect(selected()).toBeNull();
});
