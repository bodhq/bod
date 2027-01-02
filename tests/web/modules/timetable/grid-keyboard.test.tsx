import { moveGridFocus } from "@modules/timetable/grid/grid-interaction";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

afterEach(cleanup);

function focusStart() {
  const buttons = screen.getAllByRole("button");
  for (const button of buttons) button.scrollIntoView = vi.fn();
  mustExist(buttons[0]).focus();
  return buttons;
}

function move(key: string, destination: HTMLElement) {
  expect(fireEvent.keyDown(mustExist(document.activeElement), { key })).toBe(false);
  expect(destination).toHaveFocus();
  expect(destination.scrollIntoView).toHaveBeenCalled();
}

it("keeps the period across days and skips empty or unavailable slots", () => {
  render(
    <table onKeyDown={moveGridFocus}>
      <tbody>
        <tr>
          <td>
            <button type="button" className="timetable-lesson-content">
              MAT
            </button>
          </td>
          <td>
            <button type="button" className="planner-place" disabled>
              Obsazeno
            </button>
          </td>
          <td>
            <button type="button" className="planner-place">
              Volno
            </button>
          </td>
        </tr>
        <tr>
          <td />
          <td />
          <td />
        </tr>
        <tr>
          <td>
            <button type="button" className="timetable-lesson-content">
              AJ
            </button>
          </td>
          <td />
          <td>
            <button type="button" className="timetable-lesson-content">
              TV
            </button>
          </td>
        </tr>
      </tbody>
    </table>,
  );
  const buttons = focusStart();
  for (const event of [
    { key: "ArrowRight", shiftKey: true },
    { key: "ArrowUp" },
    { key: "Enter" },
  ]) {
    expect(fireEvent.keyDown(mustExist(buttons[0]), event)).toBe(true);
    expect(buttons[0]).toHaveFocus();
  }
  move("ArrowRight", mustExist(buttons[2]));
  move("ArrowDown", mustExist(buttons[4]));
  move("ArrowLeft", mustExist(buttons[3]));
  move("ArrowUp", mustExist(buttons[0]));
});

it.each([true, false])("follows parallel lesson layout (side by side = %s)", (horizontal) => {
  render(
    <ol onKeyDown={moveGridFocus}>
      <li data-slot="1">
        <button type="button" className="timetable-lesson-content">
          AJ
        </button>
        <button type="button" className="timetable-more">
          Další
        </button>
      </li>
      <li data-slot="2">
        <button type="button" className="timetable-lesson-content">
          TV
        </button>
      </li>
    </ol>,
  );
  const buttons = focusStart();
  mustExist(buttons[0]).getBoundingClientRect = () => new DOMRect(0, 0, 60, 60);
  mustExist(buttons[1]).getBoundingClientRect = () =>
    new DOMRect(horizontal ? 60 : 0, horizontal ? 0 : 60, 60, 60);
  move(horizontal ? "ArrowRight" : "ArrowDown", mustExist(buttons[1]));
  move(horizontal ? "ArrowLeft" : "ArrowUp", mustExist(buttons[0]));
  move(horizontal ? "ArrowDown" : "ArrowRight", mustExist(buttons[2]));
});
