import "@modules/rooms/i18n";
import { RoomAssignments } from "@modules/rooms/inventory/components/RoomAssignments";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  confirm: vi.fn(),
  remove: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@core/records/catalog", async (original) => ({
  ...(await original<typeof import("@core/records/catalog")>()),
  useRecordCatalog: () => ({
    getResource: (path: string) => ({ path, parseCreate: (v: unknown) => v }),
  }),
}));
vi.mock("@core/records/hooks/useReferenceNames", () => ({
  useReferenceNames: () => ({ teaching_groups: { a: "Třída A", b: "Třída B" } }),
}));
vi.mock("@core/records/queries", () => ({
  recordQueries: {
    all: (resource: { path: string }) => ({ queryKey: [resource.path], queryFn: api.list }),
  },
}));
vi.mock("@core/records/api", async (original) => ({
  ...(await original<typeof import("@core/records/api")>()),
  request: api.post,
  patchRow: api.patch,
}));
vi.mock("@core/records/hooks/useWorkspaceRefresh", () => ({
  useWorkspaceRefresh: () => api.refresh,
}));
vi.mock("@core/records/hooks/useRemoveRecord", () => ({ useRemoveRecord: () => api.remove }));
vi.mock("@core/ui/overlays/ConfirmProvider", async (original) => ({
  ...(await original<typeof import("@core/ui/overlays/ConfirmProvider")>()),
  useConfirm: () => api.confirm,
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function open(rows: unknown[], groups = false) {
  api.list.mockResolvedValue(rows);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RoomAssignments room={{ id: "A" }} groups={groups} />
    </QueryClientProvider>,
  );
}

function closure(reason: string, year: number, room_id = "A") {
  return {
    id: reason,
    reason,
    room_id,
    starts_at: year + "-01-01T10:00:00Z",
    ends_at: year + "-01-01T11:00:00Z",
  };
}

it("groups closures by time, nearest upcoming then most recent past, and filters by room", async () => {
  open([
    closure("Oprava", 2095),
    closure("Malování", 2090),
    closure("Jinde", 2090, "B"),
    closure("Starší", 2000),
    closure("Novější", 2020),
  ]);
  const search = await screen.findByRole("searchbox");
  expect(
    screen.getAllByRole("listitem").map((row) => row.querySelector("strong")?.textContent),
  ).toEqual(["Malování", "Oprava", "Novější", "Starší"]);
  fireEvent.change(search, { target: { value: "MALOVANI" } });
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  fireEvent.change(search, { target: { value: "Jinde" } });
  expect(screen.getByText("Hledání nemá žádné výsledky.")).toBeVisible();
});

it("requires confirmation to detach the selected home group", async () => {
  const row = { group_id: "a", room_id: "A" };
  open([row, { group_id: "b", room_id: "B" }], true);
  await screen.findByText("Třída A");
  expect(screen.queryByText("Třída B")).toBeNull();
  fireEvent.click(screen.getByText("Odebrat přiřazení"));
  expect(api.remove).not.toHaveBeenCalled();
  const confirmation = mustExist(api.confirm.mock.calls[0])[0];
  expect(confirmation.destructive).toBe(true);
  await confirmation.onConfirm();
  expect(api.remove).toHaveBeenCalledWith(
    expect.objectContaining({ path: "group_home_rooms" }),
    row,
  );
});

it.each([
  false,
  true,
])("saves a closure on the selected room and refreshes it, editing %s", async (editing) => {
  const row = closure("Oprava", 2090);
  open(editing ? [row] : []);
  fireEvent.click(
    await screen.findByRole("button", { name: editing ? /Upravit omezení/ : /Přidat omezení/ }),
  );
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByRole("textbox", { name: /Důvod/ }), {
    target: { value: "  Rekonstrukce  " },
  });
  fireEvent.click(dialog.getByRole("button", { name: /Uložit/ }));
  await waitFor(() => expect(api.refresh).toHaveBeenCalledTimes(1));
  if (editing) {
    expect(api.patch).toHaveBeenCalledWith(
      expect.anything(),
      row,
      expect.objectContaining({ reason: "Rekonstrukce" }),
    );
    expect(api.post).not.toHaveBeenCalled();
  } else {
    expect(api.post).toHaveBeenCalledWith("POST", "room_unavailability", {
      body: expect.objectContaining({ room_id: "A", reason: "Rekonstrukce" }),
    });
  }
});
