import type { RoomBookingProps } from "@modules/rooms/public";
import type { ComponentProps } from "react";

import { apiClient } from "@core/api/client";
import { ExtensionProvider } from "@core/modules/extensions";
import { RoomCheck } from "@modules/rooms/availability/components/RoomCheck";
import { roomInterval } from "@modules/rooms/availability/components/RoomPeriod";
import { RoomFinder } from "@modules/rooms/availability/views/RoomFinder";
import "@modules/rooms/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

function Booking({ available, children, onSaved }: RoomBookingProps) {
  return children(
    available
      ? (id) => (
          <button type="button" onClick={onSaved}>
            Rezervovat {id}
          </button>
        )
      : undefined,
  );
}

function finder(status = "available") {
  const calls: URLSearchParams[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    const url = new URL(req.url);
    if (url.pathname.endsWith("/equipment/types")) return Response.json([]);
    if (!url.pathname.endsWith("/rooms/availability")) return new Response(null, { status: 404 });
    calls.push(url.searchParams);
    return Response.json(
      Number(url.searchParams.get("minimum_capacity")) > 25
        ? []
        : [
            {
              id: "room",
              status,
              reasons: [],
              equipment: [{ code: "pc", name: "Počítač", quantity: 20 }],
            },
          ],
    );
  });
  const selected = vi.fn();
  const building = vi.fn();
  const detail = vi.fn(() => null);
  const room = {
    id: "room",
    code: "D201",
    name: "Laboratoř",
    capacity: 25,
    x: 1,
    y: 1,
    width: 3,
    height: 3,
  };
  const floor = {
    id: "floor",
    name: "Patro",
    width: 10,
    height: 10,
    rooms: [room],
    matches: [room],
  };
  const model = {
    types: [{ id: "lab", code: "lab", name: "Odborná" }],
    locations: [],
    building: "",
    setBuilding: building,
    setSelectedId: selected,
    groupRooms: (ids: Set<string>) =>
      ids.has("room") ? [{ id: "area", name: "Škola", floors: [floor] }] : [],
  } as unknown as ComponentProps<typeof RoomFinder>["model"];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ExtensionProvider value={{ "rooms.booking": Booking }}>
        <RoomFinder
          model={model}
          initial={{ q: "D2", type: "lab", capacity: "20" }}
          renderDetail={detail}
          onClose={vi.fn()}
        />
      </ExtensionProvider>
    </QueryClientProvider>,
  );
  return { calls, selected, building, detail };
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("invalidates booking when revising capacity and resets empty results", async () => {
  const { calls, selected, building, detail } = finder();
  click("Najít učebnu");
  expect(await screen.findByText("Rezervovat room")).toBeVisible();
  expect(screen.getByText("Počítač: 20")).toBeVisible();
  expect(Object.fromEntries(mustExist(calls[0]))).toMatchObject({
    q: "D2",
    room_type_code: "lab",
    minimum_capacity: "20",
    available_only: "true",
  });
  const query = mustExist(calls[0]);
  expect(
    Date.parse(mustExist(query.get("ends_at"))) - Date.parse(mustExist(query.get("starts_at"))),
  ).toBe(45 * 60000);
  fireEvent.click(within(screen.getByRole("figure")).getByRole("button"));
  expect(selected).toHaveBeenCalledWith("room", { section: "", roomOrigin: "" });
  click("Upravit hledání");
  expect(screen.queryByText("Rezervovat room")).toBeNull();
  expect(detail).toHaveBeenLastCalledWith(undefined);
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "30" } });
  click("Najít učebnu");
  fireEvent.click(await screen.findByRole("button", { name: "Zrušit filtry" }));
  expect(screen.getByRole("spinbutton")).toHaveValue(1);
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(building).toHaveBeenCalledWith("");
  expect(mustExist(calls[1]).get("minimum_capacity")).toBe("30");
});

it.each([
  ["occupied", "Obsazená"],
  ["unverified", "Dostupnost není ověřená"],
])("shows a %s room without offering booking", async (status, label) => {
  const { calls } = finder(status);
  fireEvent.click(screen.getByRole("checkbox"));
  click("Najít učebnu");
  expect(await screen.findByText(label)).toBeVisible();
  expect(mustExist(calls[0]).get("available_only")).toBe("false");
  expect(screen.queryByText("Rezervovat room")).toBeNull();
});

it("enforces a positive search period of at most 31 days", () => {
  const starts = "2026-01-01T10:00";
  expect(roomInterval({ starts, ends: starts })).toBeNull();
  expect(roomInterval({ starts, ends: "2026-02-01T10:00" })).not.toBeNull();
  expect(roomInterval({ starts, ends: "2026-02-01T10:01" })).toBeNull();
});

const period = { starts: "2026-09-10T09:00", ends: "2026-09-10T09:45" };
const free = { id: "room", code: "D201", status: "available", reasons: [] };
const busy = { ...free, status: "occupied", reasons: ["reservation_occupied"] };

function check(pages: unknown[][], initial = period, active = true) {
  const calls: URLSearchParams[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (req: Request) => {
    calls.push(new URL(req.url).searchParams);
    return Response.json(pages.shift() ?? []);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const panel = (id: string, code: string) => (
    <QueryClientProvider client={client}>
      <ExtensionProvider value={{ "rooms.booking": Booking }}>
        <RoomCheck room={{ id, code, is_active: active }} initialPeriod={initial} />
      </ExtensionProvider>
    </QueryClientProvider>
  );
  const view = render(panel("room", "D201"));
  return { calls, switchRoom: () => view.rerender(panel("other", "D202")) };
}

it("uses the exact room on a later page and checks availability again after a booking", async () => {
  const others = Array.from({ length: 100 }, (_, i) => ({ ...busy, id: String(i) }));
  const { calls } = check([others, [free], [busy]]);
  fireEvent.click(await screen.findByRole("button", { name: "Rezervovat room" }));
  await screen.findByText("Učebna je rezervovaná.");
  expect(screen.queryByText("Rezervovat room")).toBeNull();
  expect(calls.map((q) => q.get("offset"))).toEqual(["0", "100", "0"]);
  expect(Object.fromEntries(mustExist(calls[0]))).toMatchObject({
    q: "D201",
    available_only: "false",
    ...roomInterval(period),
  });
});

it("checks the new room instead of using a similar result from the previous search", async () => {
  const { calls, switchRoom } = check([
    [free, { ...free, id: "other", code: "D202" }],
    [{ ...busy, id: "other", code: "D202" }],
  ]);
  await screen.findByText("Rezervovat room");
  switchRoom();
  expect(screen.queryByText("Rezervovat other")).toBeNull();
  await screen.findByText("Obsazená");
  expect(calls.map((q) => q.get("q"))).toEqual(["D201", "D202"]);
});

it("does not offer a room missing from the result and rechecks the same interval on demand", async () => {
  const { calls } = check([[], [free]]);
  await screen.findByText("Dostupnost není ověřená");
  expect(screen.queryByText("Rezervovat room")).toBeNull();
  click("Ověřit dostupnost");
  await screen.findByText("Rezervovat room");
  expect(calls[1]?.toString()).toEqual(calls[0]?.toString());
});

it("rejects a reversed interval without asking for availability", async () => {
  const { calls } = check([], { starts: period.ends, ends: period.starts });
  click("Ověřit dostupnost");
  await screen.findByText(/Zadejte platné období/);
  expect(calls).toHaveLength(0);
});

it("keeps inactive rooms out of the availability search", () => {
  const { calls } = check([], period, false);
  expect(screen.getByText(/po opětovné aktivaci učebny/)).toBeVisible();
  expect(calls).toHaveLength(0);
});

it("does not offer booking when two pages disagree on the same room", async () => {
  const others = Array.from({ length: 99 }, (_, i) => ({ ...free, id: String(i) }));
  check([[free, ...others], [busy]]);
  await screen.findByText("Dostupnost není ověřená");
  expect(screen.queryByText("Rezervovat room")).toBeNull();
});
