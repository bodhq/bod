import "@modules/timetable/i18n";
import { useLessonDrag } from "@modules/timetable/planning/editor/hooks/useLessonDrag";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { placement } from "./version-fixture";

const original = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
afterEach(() => {
  cleanup();
  fireEvent.pointerDown(document.body);
  if (original) Object.defineProperty(document, "elementFromPoint", original);
  else Reflect.deleteProperty(document, "elementFromPoint");
  vi.useRealTimers();
});

function editor(source: "assignment" | "entry", locked = false) {
  vi.useFakeTimers();
  const calendar = vi.fn();
  const restore = vi.fn();
  const chooseDay = vi.fn();
  const place = vi.fn();
  const entry = placement("slot", { is_locked: locked });
  const assignment = { id: entry.teaching_assignment_id };
  function Board({ revision = "v1", week = "a", writable = true }) {
    const studio = {
      data: { overview: { revision } },
      week: { id: week },
      writable,
      assignments: [assignment],
      backlog: [assignment],
      visibleEntries: [entry],
      label: () => "ČJ",
    } as unknown as Parameters<typeof useLessonDrag>[0];
    const drag = useLessonDrag(studio, true, calendar, restore);
    const current = source === "assignment" ? drag.assignment : drag.entry;
    return (
      <div className="planner-workbench" data-pane="work">
        <button
          type="button"
          onPointerDown={(event) => {
            if (source === "assignment") drag.startAssignment?.(event, assignment.id);
            else drag.start(event, entry);
          }}
        >
          Hodina
        </button>
        <label className="timetable-day-picker">
          <input type="radio" onClick={chooseDay} />
          Středa
        </label>
        <span ref={drag.notice} />
        <div ref={drag.target(() => (current ? { onPlace: place } : undefined))}>Cíl</div>
      </div>
    );
  }
  const { rerender } = render(<Board />);
  const button = screen.getByRole("button");
  const mouse = { pointerType: "mouse", pointerId: 1, isPrimary: true, button: 0, buttons: 1 };
  let target = screen.getByText("Cíl");
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => target });
  fireEvent.pointerDown(button, mouse);
  function move(element: HTMLElement) {
    target = element;
    fireEvent.pointerMove(button, { ...mouse, clientX: 120, clientY: 100 });
    act(() => vi.advanceTimersToNextFrame());
  }
  move(target);
  return {
    calendar,
    restore,
    chooseDay,
    place,
    update: (props: Parameters<typeof Board>[0]) => rerender(<Board {...props} />),
    hover: () => move(screen.getByRole("radio")),
    end: () => fireEvent.pointerUp(button, { ...mouse, buttons: 0 }),
    cancel: () => fireEvent.pointerCancel(button, mouse),
  };
}

it.each(["assignment", "entry"] as const)("places a current %s only on release", (source) => {
  const view = editor(source);
  expect(view.place).not.toHaveBeenCalled();
  view.end();
  expect(view.place).toHaveBeenCalledOnce();
  expect(view.restore).not.toHaveBeenCalled();
});

it.each([
  { revision: "v2" },
  { week: "b" },
  { writable: false },
])("invalidates the active target on studio change %j", (changes) => {
  const view = editor("entry");
  view.update(changes);
  view.end();
  expect(view.place).not.toHaveBeenCalled();
});

it("does not start dragging a locked lesson", () => {
  const view = editor("entry", true);
  view.end();
  expect(view.place).not.toHaveBeenCalled();
});

it.each([
  true,
  false,
])("restores the work pane and clears day hover timers on cancel (early=%s)", (early) => {
  const view = editor("assignment");
  expect(view.calendar).toHaveBeenCalledOnce();
  view.hover();
  if (!early) act(() => vi.advanceTimersByTime(450));
  view.cancel();
  act(() => vi.advanceTimersByTime(500));
  expect(view.chooseDay).toHaveBeenCalledTimes(early ? 0 : 1);
  expect(view.restore).toHaveBeenCalledOnce();
  expect(view.place).not.toHaveBeenCalled();
});
