import { apiClient } from "@core/api/client";
import "@modules/rooms/i18n";
import { RoomStudio } from "@modules/rooms/inventory/views/RoomStudio";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseOption, openActions } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

const types = [
  { code: "lab", name: "Laboratoř" },
  { code: "gym", name: "Tělocvična" },
];
const rooms = [
  { id: "one", code: "D201", name: "Chemie", capacity: 18, room_type_code: "lab" },
  { id: "two", code: "D202", name: "Sport", capacity: 30, room_type_code: "gym" },
];

async function studio(mode = "") {
  const writes: Request[] = [];
  let failed = false;
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method !== "GET") {
      writes.push(req.clone());
      if (mode === "offline" && writes.length === 1) throw new TypeError("offline");
      return Response.json(await req.json());
    }
    if (path.endsWith("/room-types/lab")) {
      const wrong = mode === "mismatch" && !failed;
      failed = true;
      return Response.json(types[wrong ? 1 : 0]);
    }
    if (path.endsWith("/rooms")) return Response.json(rooms);
    if (path.endsWith("/room-types")) return Response.json(types);
    return Response.json([]);
  });
  mountWorkspace(<RoomStudio />);
  const button = await screen.findByRole("button", { name: "Správa učeben" });
  return {
    writes,
    manage: (name: string) => fireEvent.click(within(openActions(button)).getByText(name)),
  };
}

it("keeps the room draft through a failed save and resubmits the selected type", async () => {
  const { writes } = await studio("offline");
  fireEvent.click(screen.getByRole("button", { name: "Nová učebna" }));
  const form = within(screen.getByRole("dialog"));
  const save = form.getByRole("button", { name: "Uložit učebnu" });
  expect(save).toBeDisabled();
  fireEvent.change(form.getByRole("textbox", { name: /Zkratka/ }), { target: { value: " D203 " } });
  fireEvent.change(form.getByRole("textbox", { name: /Název/ }), { target: { value: " Fyzika " } });
  fireEvent.change(form.getByRole("spinbutton"), { target: { value: "22" } });
  await chooseOption(form.getByRole("combobox"), "Laboratoř");
  fireEvent.click(save);
  await form.findByRole("alert");
  expect(form.getByRole("spinbutton")).toHaveValue(22);
  fireEvent.click(save);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(writes).toHaveLength(2);
  for (const req of writes) {
    expect(req.method).toBe("POST");
    expect(req.url).toMatch(/\/rooms$/);
    expect(await req.json()).toMatchObject({
      name: "Fyzika",
      code: "D203",
      capacity: 22,
      room_type_code: "lab",
    });
  }
});

it("clears room type and capacity while preserving text search", async () => {
  await studio();
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "D20" } });
  const toggle = screen.getByRole("button", { name: "Typ a kapacita" });
  fireEvent.click(toggle);
  await chooseOption(screen.getByRole("combobox", { name: "Typ prostoru" }), "Tělocvična");
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "25" } });
  expect(screen.queryByText("Chemie")).toBeNull();
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("button", { name: "Zrušit typ a kapacitu" }));
  expect(search).toHaveValue("D20");
  expect(screen.getByText("Chemie")).toBeVisible();
  expect(screen.getByText("Sport")).toBeVisible();
});

it("refuses a different room type and retries before editing the selected code", async () => {
  const { manage, writes } = await studio("mismatch");
  manage("Typy učeben");
  const menu = openActions(await screen.findByRole("button", { name: /Akce: Laboratoř/ }));
  fireEvent.click(within(menu).getByText("Upravit typ"));
  fireEvent.click(await screen.findByRole("button", { name: "Zkusit znovu" }));
  const field = await screen.findByDisplayValue("Laboratoř");
  fireEvent.change(field, { target: { value: "Dílna" } });
  fireEvent.click(screen.getByRole("button", { name: /Uložit/ }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).method).toBe("PATCH");
  expect(mustExist(writes[0]).url).toMatch(/room-types\/lab$/);
  expect(await mustExist(writes[0]).json()).toEqual({ name: "Dílna" });
});

it("summarizes the whole inventory even when the directory is filtered", async () => {
  const { manage } = await studio();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "D201" } });
  expect(screen.queryByText("Sport")).toBeNull();
  manage("Souhrn učeben");
  const summary = await screen.findByRole("dialog", { name: "Souhrn učeben" });
  expect(summary).toHaveTextContent("Učeben: 2");
  expect(summary).toHaveTextContent("Aktivních: 2");
  expect(summary).toHaveTextContent("Míst: 48");
  fireEvent.keyDown(summary, { key: "Escape" });
  expect(screen.getByRole("searchbox")).toHaveValue("D201");
});

it("creates a room type without writing any room", async () => {
  const { manage, writes } = await studio();
  manage("Typy učeben");
  fireEvent.click(await screen.findByRole("button", { name: "Nový typ" }));
  const form = within(await screen.findByRole("dialog", { name: "Nový typ" }));
  fireEvent.change(form.getByRole("textbox", { name: /Zkratka/ }), { target: { value: "music" } });
  fireEvent.change(form.getByRole("textbox", { name: /Název/ }), { target: { value: "Hudebna" } });
  fireEvent.click(form.getByRole("button", { name: /Uložit|Vytvořit/ }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).method).toBe("POST");
  expect(mustExist(writes[0]).url).toMatch(/room-types$/);
  expect(await mustExist(writes[0]).json()).toEqual({ code: "music", name: "Hudebna" });
});
