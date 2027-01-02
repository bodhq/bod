import type { RoomsRead } from "@bod/api-client/types.gen";
import type { SchoolPlan } from "@modules/rooms/floor-plans/school-plan";

import { SchoolCanvas } from "@modules/rooms/floor-plans/components/SchoolCanvas";
import "@modules/rooms/i18n";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { openActions, render } from "../../render";

const rooms = Array.from({ length: 14 }, (_, i) => ({
  id: "room" + i,
  code: "R" + i,
  name: "Učebna " + i,
})) as RoomsRead[];
const plan: SchoolPlan = {
  version: 1,
  betweenBuildings: "5",
  links: [],
  buildings: [
    {
      id: "b",
      code: "A",
      name: "Areál",
      x: 80,
      y: 140,
      betweenFloors: "2",
      floors: [
        { id: "lower", number: 0, name: "Přízemí", cost: "1", roomIds: rooms.map((r) => r.id) },
        { id: "upper", number: 1, name: "Patro", cost: "1", roomIds: [] },
      ],
    },
  ],
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function canvas(desktop = false) {
  if (desktop) {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1200);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(600);
  }
  const props = {
    plan,
    rooms,
    selected: [] as string[],
    matchingIds: new Set<string>(),
    disabled: false,
    search: "",
    onMove: vi.fn(),
    onSelect: vi.fn(),
    onEdit: vi.fn(),
    onChange: vi.fn(),
    onRemove: vi.fn(),
  };
  const { rerender } = render(<SchoolCanvas {...props} />);
  return {
    ...props,
    update: (next: Partial<typeof props>) => rerender(<SchoolCanvas {...props} {...next} />),
  };
}

it("keeps a selected room visible when collapsed and exposes destination floors during search", () => {
  const view = canvas();
  expect(screen.queryByText("R13")).toBeNull();
  fireEvent.click(screen.getByText(/Zobrazit další/));
  fireEvent.click(screen.getByText("R13"));
  expect(view.onSelect).toHaveBeenCalledWith("room13");
  const search = { search: "R13", matchingIds: new Set(["room13"]) };
  view.update(search);
  expect(screen.queryByText("R0")).toBeNull();
  expect(screen.queryByText("Patro")).toBeNull();
  view.update({ ...search, selected: ["room13"] });
  fireEvent.click(screen.getByRole("button", { name: /Přesunout výběr/ }));
  expect(view.onMove).toHaveBeenCalledWith("upper");
  view.update({ selected: ["room13"] });
  fireEvent.click(screen.getByText(/Zobrazit méně/));
  expect(screen.getByText("R13")).toBeVisible();
  expect(screen.queryByText("R12")).toBeNull();
});

it("accepts only a known room while editing is enabled", () => {
  const view = canvas();
  const values = new Map<string, string>();
  const dataTransfer = {
    setData: (key: string, value: string) => values.set(key, value),
    getData: (key: string) => values.get(key),
    get types() {
      return [...values.keys()];
    },
    dropEffect: "",
  };
  const floor = screen.getByText("Patro");
  fireEvent.dragStart(screen.getByText("R0"), { dataTransfer });
  fireEvent.dragOver(floor, { dataTransfer });
  expect(dataTransfer.dropEffect).toBe("move");
  fireEvent.drop(floor, { dataTransfer });
  expect(view.onMove).toHaveBeenCalledWith("upper", "room0");
  view.update({ disabled: true });
  fireEvent.drop(floor, { dataTransfer });
  view.update({ disabled: false });
  values.clear();
  fireEvent.drop(floor, { dataTransfer });
  expect(view.onMove).toHaveBeenCalledOnce();
});

it("routes area actions to the selected building and floor", () => {
  const view = canvas();
  openActions(screen.getByRole("button", { name: "Možnosti pro Areál" }));
  fireEvent.click(screen.getByText("Přidat patro"));
  expect(view.onEdit).toHaveBeenCalledWith({ kind: "floor", buildingId: "b" });
  const menu = openActions(screen.getByRole("button", { name: "Možnosti pro Areál, Patro" }));
  fireEvent.click(within(menu).getByText("Odebrat patro"));
  expect(view.onRemove).toHaveBeenCalledWith("b", "upper");
});

it("scales building movement, bounds keyboard placement and discards interrupted previews", () => {
  const view = canvas(true);
  const handle = mustExist(document.querySelector<HTMLElement>(".school-building-handle"));
  handle.setPointerCapture = vi.fn();
  const pointer = { pointerId: 7, button: 0, clientX: 0, clientY: 0 };
  fireEvent.keyDown(handle, { key: "ArrowLeft" });
  expect(view.onChange.mock.lastCall?.[0].buildings[0].x).toBe(60);
  fireEvent.click(screen.getByLabelText("Přiblížit plán"));
  expect(screen.getByText("115 %")).toBeVisible();
  fireEvent.pointerDown(handle, pointer);
  fireEvent.pointerMove(handle, { ...pointer, clientX: 115, clientY: -230 });
  fireEvent.pointerUp(handle, pointer);
  expect(view.onChange.mock.lastCall?.[0].buildings[0]).toMatchObject({ x: 180, y: 100 });
  fireEvent.pointerDown(handle, pointer);
  fireEvent.pointerMove(handle, { ...pointer, clientX: 230 });
  fireEvent(window, new Event("blur"));
  fireEvent.pointerUp(handle, pointer);
  fireEvent.pointerDown(handle, pointer);
  fireEvent.pointerMove(handle, { ...pointer, clientX: 230 });
  view.update({ disabled: true });
  view.update({ disabled: false });
  fireEvent.pointerUp(handle, pointer);
  expect(view.onChange).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByLabelText("Celý plán"));
  fireEvent.click(screen.getByLabelText("Uspořádat budovy"));
  expect(view.onChange.mock.lastCall?.[0].buildings[0]).toMatchObject({ x: 24, y: 100 });
});

it("pans the viewport without writing to the plan", () => {
  const view = canvas(true);
  const area = screen.getByLabelText("Posouvatelný plán školy");
  area.setPointerCapture = vi.fn();
  const world = area.firstElementChild as HTMLElement;
  const before = world.style.transform;
  fireEvent.keyDown(area, { key: "ArrowDown" });
  expect(world.style.transform).not.toBe(before);
  fireEvent.pointerDown(area, { pointerId: 1, button: 0 });
  fireEvent.pointerMove(area, { pointerId: 1, clientX: 50 });
  expect(area).toHaveAttribute("data-panning", "true");
  fireEvent.lostPointerCapture(area, { pointerId: 1 });
  expect(area).toHaveAttribute("data-panning", "false");
  expect(view.onChange).not.toHaveBeenCalled();
});
