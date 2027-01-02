import { apiClient } from "@core/api/client";
import { RoomEquipment } from "@modules/rooms/equipment/components/RoomEquipment";
import "@modules/rooms/i18n";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseOption } from "../../render";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});
const equipment = { room_id: "r", equipment_code: "pc", quantity: 3, revision: "v1" };

function setup(rows = [equipment]) {
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({});
    }
    if (url.pathname.endsWith("/types"))
      return Response.json([
        { code: "pc", name: "Počítač", is_active: true, revision: "t1" },
        { code: "tv", name: "Televize", is_active: false, revision: "t2" },
      ]);
    return Response.json(url.searchParams.get("room_id") === "r" ? rows : []);
  });
  const view = mountWorkspace(<RoomEquipment roomId="r" />);
  return { view, writes };
}

function change(field: HTMLElement, value: string) {
  fireEvent.change(field, { target: { value } });
}

async function open(name: string) {
  fireEvent.click(await screen.findByRole("button", { name }));
  return within(await screen.findByRole("dialog"));
}

async function save(writes: Request[]) {
  const dialogs = screen.getAllByRole("dialog");
  fireEvent.click(within(mustExist(dialogs.at(-1))).getByRole("button", { name: "Uložit" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  return mustExist(writes[0]).json();
}

it.each([
  "Přidat vybavení",
  "Upravit",
  "Odebrat vybavení",
])("scopes %s to the reviewed quantity and revision", async (name) => {
  const add = name === "Přidat vybavení";
  const remove = name === "Odebrat vybavení";
  const { writes } = setup(add ? [] : [equipment]);
  await screen.findByText(add ? /Učebna zatím nemá/ : "Počítač");
  const dialog = await open(name);
  if (add) await chooseOption(dialog.getByRole("combobox"), "Počítač");
  const submit = dialog.getByRole("button", { name: "Uložit" });
  expect(submit).toBeDisabled();
  change(dialog.getByRole("textbox", { name: /Důvod/ }), "Inventura");
  if (!remove) {
    const quantity = dialog.getByRole("spinbutton");
    change(quantity, "0");
    expect(submit).toBeDisabled();
    change(quantity, "7");
  }
  expect(await save(writes)).toMatchObject({
    room_id: "r",
    equipment_code: "pc",
    reason: "Inventura",
    expected_revision: add ? null : "v1",
    ...(remove ? {} : { quantity: 7 }),
  });
  expect(mustExist(writes[0]).url.endsWith(remove ? "/fixed/remove" : "/fixed")).toBe(true);
});

it("closes a pending removal when switching rooms", async () => {
  const { view, writes } = setup();
  const dialog = await open("Odebrat vybavení");
  change(dialog.getByRole("textbox"), "Vyřazení");
  view.rerender(<RoomEquipment roomId="another" />);
  await screen.findByText(/Učebna zatím nemá/);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(writes).toEqual([]);
});

it("does not offer equipment belonging to another room", async () => {
  setup([{ ...equipment, room_id: "other" }]);
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: "Upravit" })).toBeNull();
});

it.each([true, false])("validates catalogue changes, new=%s", async (create) => {
  const { writes } = setup();
  const catalogue = await open("Druhy vybavení");
  await catalogue.findByText("Vyřazený druh vybavení");
  fireEvent.click(
    create
      ? catalogue.getByRole("button", { name: "Nový druh vybavení" })
      : mustExist(catalogue.getAllByRole("button", { name: "Upravit" })[0]),
  );
  const form = within(
    await screen.findByRole("dialog", {
      name: create ? "Nový druh vybavení" : "Upravit druh vybavení",
    }),
  );
  change(form.getByRole("textbox", { name: /Název/ }), "Projektor");
  if (create) {
    const code = form.getByRole("textbox", { name: /Kód/ });
    change(code, "Špatně");
    expect(form.getByRole("button", { name: "Uložit" })).toBeDisabled();
    change(code, "projektor");
  } else {
    fireEvent.click(form.getByRole("checkbox"));
    change(form.getByRole("textbox", { name: /Důvod/ }), "Oprava");
  }
  expect(await save(writes)).toMatchObject(
    create
      ? { code: "projektor", name: "Projektor" }
      : { name: "Projektor", reason: "Oprava", expected_revision: "t1", is_active: false },
  );
  expect(mustExist(writes[0]).method).toBe(create ? "POST" : "PATCH");
});
