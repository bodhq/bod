import type { ScopeModel } from "@modules/timetable/schedule/entities";

import "@modules/timetable/i18n";
import { SchedulePicker } from "@modules/timetable/schedule/components/SchedulePicker";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { openActions, render } from "../../render";

afterEach(cleanup);

const room = { id: "room:r", kind: "room", name: "D201", label: "Učebna D201" } as const;
const teacher = {
  id: "teacher:t",
  kind: "teacher",
  name: "Jana Nová",
  label: "Vyučující Jana Nová",
} as const;

async function open() {
  const model: ScopeModel = {
    visible: [],
    selected: room,
    scope: room.id,
    options: [teacher, room],
    unavailable: false,
    saved: [room.id],
    recent: [teacher.id, room.id],
    toggle: vi.fn(),
    choose: vi.fn(),
  };
  render(<SchedulePicker model={model} button={{ current: null }} />);
  const popup = openActions(screen.getByRole("button", { name: room.label }));
  // jsdom keeps the native popover hidden after the synthetic toggle.
  popup.style.display = "block";
  const search = await screen.findByRole("searchbox");
  return { model, search };
}

it("keeps favorites ahead of recent items and navigates them by keyboard", async () => {
  const { model, search } = await open();
  fireEvent.keyDown(search, { key: "ArrowUp" });
  expect(screen.getByRole("button", { name: teacher.label })).toHaveFocus();
  fireEvent.keyDown(mustExist(document.activeElement), { key: "ArrowDown" });
  expect(
    screen.getAllByRole("button", { name: room.label }).some((el) => el === document.activeElement),
  ).toBe(true);
  fireEvent.keyDown(mustExist(document.activeElement), { key: "ArrowUp" });
  expect(search).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: /Odebrat D201/ }));
  expect(model.toggle).toHaveBeenCalledWith(room.id);
  expect(model.choose).not.toHaveBeenCalled();
});

it("selects only a matching timetable and ignores Enter during composition", async () => {
  const { model, search } = await open();
  fireEvent.click(screen.getByRole("radio", { name: "Vyučující" }));
  fireEvent.change(search, { target: { value: "D201" } });
  expect(screen.getByText(/Pro tento týden nejsou/)).toBeVisible();
  fireEvent.keyDown(search, { key: "Enter" });
  fireEvent.change(search, { target: { value: "nova" } });
  fireEvent.keyDown(search, { key: "Enter", isComposing: true });
  expect(model.choose).not.toHaveBeenCalled();
  fireEvent.keyDown(search, { key: "Enter" });
  expect(model.choose).toHaveBeenCalledExactlyOnceWith(teacher);
});
