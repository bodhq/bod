import type { Widget } from "@application/overview/widgets/catalog";
import type { User } from "@core/auth/api";

import { ModuleCatalog } from "@application/catalog";
import "@application/i18n";
import { useOverview } from "@application/overview/hooks/useOverview";
import { largeRoomSeats } from "@application/overview/widgets/catalog";
import { sampleLimit } from "@application/overview/widgets/data";
import { WidgetGrid } from "@application/overview/widgets/WidgetGrid";
import { WidgetSettings } from "@application/overview/widgets/WidgetSettings";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import rooms from "@modules/rooms/entry";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../must-exist";
import { chooseOption, render } from "../render";

const original = apiClient.getConfig().baseUrl;
const user = { id: "widget-test", active_role: "admin", permissions: ["rooms.manage"] } as User;
const key = `bod-overview-v1:${user.id}:${user.active_role}`;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
  localStorage.removeItem(key);
});

function Dashboard({ settings }: { settings: boolean }) {
  const model = useOverview();
  return settings ? <WidgetSettings model={model} /> : <WidgetGrid model={model} />;
}

function show(widgets: Widget[], count = 6, settings = false) {
  const rows = Array.from({ length: count }, (_, i) => ({
    id: String(i),
    code: `D${i}`,
    name: `Učebna ${i}`,
    is_active: true,
    capacity: count - i,
    room_type_code: `Typ ${i}`,
  }));
  const requests = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname !== "/api/v1/rooms" || request.method !== "GET")
      return new Response(null, { status: 404 });
    const offset = Number(url.searchParams.get("offset"));
    return Response.json(rows.slice(offset, offset + Number(url.searchParams.get("limit"))));
  });
  vi.stubGlobal("fetch", requests);
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  localStorage.setItem(key, JSON.stringify({ widgets }));
  useAuthStore.setState({ user });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <ModuleCatalog.Provider value={{ modules: [rooms], failures: [] }}>
        <Dashboard settings={settings} />
      </ModuleCatalog.Provider>
    </QueryClientProvider>,
  );
  return requests;
}

it.each(["ring", "stacked", "bars"] as const)("keeps all seat totals in %s", async (display) => {
  show([{ id: "seats", display, wide: false }]);
  const items = await screen.findAllByRole("listitem");
  expect(items).toHaveLength(5);
  const expected = [6, 5, 4, 3, 3];
  for (const [index, item] of items.entries()) {
    const row = within(item);
    expect(row.getByText(index === 4 ? "Ostatní" : `Typ ${index}`)).toBeVisible();
    const value = String(expected[index]);
    expect(row.getByText(display === "bars" ? value + " / 21" : value)).toBeVisible();
  }
});

it("shares the room request and hides all saved metrics when permission is withdrawn", async () => {
  const requests = show(
    [
      { id: "rooms", display: "count", wide: false },
      { id: "large", display: "count", wide: false },
      { id: "seats", display: "count", wide: false },
    ],
    largeRoomSeats,
  );
  expect(await screen.findByText(String(largeRoomSeats))).toBeVisible();
  expect(screen.getByText(`Učebny s alespoň ${largeRoomSeats} místy`)).toBeVisible();
  expect(await screen.findByText("1")).toBeVisible();
  const capacity = (largeRoomSeats * (largeRoomSeats + 1)) / 2;
  expect(await screen.findByText(String(capacity))).toBeVisible();
  expect(requests).toHaveBeenCalledOnce();
  act(() => useAuthStore.setState({ user: { ...user, permissions: [] } }));
  expect(screen.queryByRole("region", { name: "Widgety" })).toBeNull();
  expect(screen.queryByText("D0")).toBeNull();
  expect(requests).toHaveBeenCalledOnce();
});

it.each([
  false,
  true,
])("shows the sample warning in both list and detail, wide=%s", async (wide) => {
  show([{ id: "rooms", display: "list", wide }], sampleLimit + 1);
  const warning = `Výběr z prvních ${sampleLimit} záznamů`;
  expect(await screen.findByText(warning)).toBeVisible();
  const visible = wide ? 6 : 3;
  expect(screen.getAllByRole("listitem")).toHaveLength(visible);
  fireEvent.click(screen.getByRole("button", { name: `Dalších ${sampleLimit - visible}` }));
  const dialog = within(await screen.findByRole("dialog", { name: "Aktivní učebny" }));
  expect(dialog.getByText(warning)).toBeVisible();
  expect(dialog.getAllByRole("listitem")).toHaveLength(sampleLimit);
  expect(dialog.queryByText(`D${sampleLimit}`)).toBeNull();
});

it("keeps widget choices and keyboard focus through reordering, removal and reset", async () => {
  const prior = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  const scroll = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: scroll,
  });
  try {
    show([{ id: "rooms", display: "list", wide: false }], 6, true);
    const saved = () => JSON.parse(mustExist(localStorage.getItem(key)));
    await chooseOption(
      screen.getByRole("combobox", { name: /Přidat widget/ }),
      "Učebny · Počet míst v aktivních učebnách",
    );
    const row = mustExist(screen.getByText("Počet míst v aktivních učebnách").closest("details"));
    expect(row.open).toBe(true);
    const summary = row.querySelector("summary");
    expect(summary).toHaveFocus();
    expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
    const controls = within(row);
    fireEvent.click(controls.getByRole("radio", { name: /Prstencový graf/ }));
    fireEvent.click(controls.getByRole("switch"));
    fireEvent.click(controls.getByRole("button", { name: /Posunout výš/ }));
    expect(saved().widgets[0]).toMatchObject({ id: "seats", display: "ring", wide: true });
    expect(summary).toHaveFocus();
    expect(controls.getByRole("button", { name: /Posunout výš/ })).toBeDisabled();
    fireEvent.click(controls.getByRole("button", { name: /Posunout níž/ }));
    expect(saved().widgets[1].id).toBe("seats");
    fireEvent.click(controls.getByRole("button", { name: /Odebrat widget/ }));
    expect(saved().widgets).toHaveLength(1);
    expect(screen.getByText("Aktivní učebny").closest("summary")).toHaveFocus();
    fireEvent.click(screen.getByRole("switch", { name: /Zobrazit widgety/ }));
    expect(saved().widgetsLast).toBe(true);
    fireEvent.click(screen.getByText("Výchozí widgety pro roli"));
    expect(saved()).toMatchObject({ widgets: null, widgetsLast: false });
  } finally {
    if (prior) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", prior);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});
