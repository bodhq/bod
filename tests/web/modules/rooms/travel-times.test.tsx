import type { User } from "@core/auth/api";

import "@application/i18n";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import "@modules/rooms/i18n";
import { TransferTimes } from "@modules/rooms/transfers/verified/views/TransferTimes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

vi.mock("@modules/rooms/inventory/hooks/useSchoolSpaces", () => ({
  useSchoolSpaces: () => ({
    queries: [],
    areas: [{ name: "Škola", floors: [{ id: "f", name: "Patro" }] }],
    rooms: ["A", "B", "C", "D"].map((id) => ({ id, code: id, name: "Sál " + id, floor_id: "f" })),
  }),
}));

const base = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: base });
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

function open(query = "", conflict = false) {
  history.replaceState(null, "", "/app/rooms?origin=A" + query);
  useAuthStore.setState({ user: { id: "owner", permissions: ["rooms.manage"] } as User });
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const commands: { path: string; body: unknown }[] = [];
  const forward = {
    from_room_id: "A",
    to_room_id: "B",
    known: true,
    seconds: 75,
    revision: "r1",
    source: "Měření",
  };
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = mustExist(new URL(req.url).pathname.split("/transfer-times").at(-1));
    if (req.method !== "GET") {
      const body = await req.json();
      commands.push({ path, body });
      if (path === "/preview" || path === "/confirm") {
        return Response.json({
          affected_entry_ids: ["entry"],
          changes: (body.selection ?? body).changes,
          confirmation_available: true,
          preview_revision: "checked",
          blocked_row: null,
          reason: null,
        });
      }
      return Response.json({ ...forward, ...body, known: !path.endsWith("remove") });
    }
    if (!path)
      return Response.json(
        conflict && commands.length ? [forward, { ...forward, to_room_id: "C" }] : [forward],
      );
    if (path === "/A/B") return Response.json(forward);
    if (path === "/B/A")
      return Response.json({ ...forward, from_room_id: "B", to_room_id: "A", seconds: 120 });
    throw new Error(path);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <TransferTimes />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return commands;
}

const button = (name: string) => screen.getByRole("button", { name });

const input = (name: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });

it("preserves the opposite time and saves only the edited direction", async () => {
  const commands = open("&destination=B");
  await screen.findByDisplayValue("Měření");
  expect(screen.getByLabelText(/Minuty/)).toHaveValue(1);
  expect(screen.getByLabelText(/Sekundy navíc/)).toHaveValue(15);
  expect(button("Uložit čas přesunu")).toBeDisabled();
  input(/Sekundy navíc/, "60");
  expect(button("Uložit čas přesunu")).toBeDisabled();
  input(/Sekundy navíc/, "30");
  fireEvent.click(button("Uložit čas přesunu"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(commands).toEqual([
    {
      path: "/A/B",
      body: {
        expected_revision: "r1",
        seconds: 90,
        source: "Měření",
        command_id: expect.any(String),
      },
    },
  ]);
});

it("loads the opposite direction without a write", async () => {
  const commands = open("&destination=B");
  fireEvent.click(await screen.findByRole("button", { name: "Opačný směr" }));
  await waitFor(() => expect(screen.getByLabelText(/Minuty/)).toHaveValue(2));
  expect(location.search).toContain("origin=B");
  expect(location.search).toContain("destination=A");
  expect(commands).toEqual([]);
});

it("requires confirmation before removing a measured time", async () => {
  const commands = open("&destination=B");
  fireEvent.click(await screen.findByRole("button", { name: "Odebrat čas" }));
  expect(commands).toEqual([]);
  const confirm = mustExist(screen.getAllByRole("dialog").at(-1));
  fireEvent.click(within(confirm).getByRole("button", { name: "Odebrat čas" }));
  await waitFor(() =>
    expect(commands).toEqual([
      {
        path: "/A/B/remove",
        body: { expected_revision: "r1", command_id: expect.any(String) },
      },
    ]),
  );
});

it.each([
  true,
  false,
])("reviews only missing routes and rechecks concurrent measurements (%s)", async (conflict) => {
  const commands = open("", conflict);
  fireEvent.click(await screen.findByRole("button", { name: "Doplnit více časů" }));
  fireEvent.click(await screen.findByLabelText(/Vybrat zobrazené/));
  fireEvent.click(button("Nastavit čas (2)"));
  input(/Minuty/, "3");
  input(/Podklad doby přesunu/, "Chůze");
  fireEvent.click(button("Zkontrolovat dopad na výuku"));
  const changes = ["C", "D"].map((to_room_id) => ({
    from_room_id: "A",
    to_room_id,
    seconds: 180,
    source: "Chůze",
  }));
  await waitFor(() => expect(commands).toEqual([{ path: "/preview", body: { changes } }]));
  if (conflict) {
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent("Sál C");
    expect(button("Uložit časy (2)")).toBeDisabled();
    expect(commands).toHaveLength(1);
  } else {
    await waitFor(() => expect(button("Uložit časy (2)")).toBeEnabled());
    fireEvent.click(button("Uložit časy (2)"));
    await waitFor(() =>
      expect(commands[1]).toMatchObject({
        path: "/confirm",
        body: { expected_revision: "checked", selection: { changes } },
      }),
    );
  }
});
