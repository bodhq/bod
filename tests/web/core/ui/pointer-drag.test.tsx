import { usePointerDrag } from "@core/ui/actions/usePointerDrag";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

const original = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
afterEach(() => {
  cleanup();
  fireEvent.pointerDown(document.body);
  if (original) Object.defineProperty(document, "elementFromPoint", original);
  else Reflect.deleteProperty(document, "elementFromPoint");
  vi.useRealTimers();
});

function board() {
  vi.useFakeTimers();
  const place = vi.fn();
  const onCancel = vi.fn();
  const onHint = vi.fn();
  const click = vi.fn();
  function Board({ problem = "", warning = "" }) {
    const drag = usePointerDrag<{ id: number }>();
    return (
      <dialog open>
        <button
          type="button"
          onClick={click}
          onPointerDown={(event) => drag.start(event, { id: 1 }, "ČJ", { onCancel, onHint })}
        >
          Hodina <span className="ui-drag-handle">Přesunout</span>
        </button>
        <div
          data-drag-scroll=""
          style={{ overflowY: "auto" }}
          ref={drag.target(
            () =>
              drag.active && {
                onPlace: place,
                problem: problem || undefined,
                warning: warning || undefined,
              },
          )}
        >
          <span>Úterý</span>
        </div>
      </dialog>
    );
  }
  const { rerender } = render(<Board />);
  const source = screen.getByRole("button");
  const cell = screen.getByText("Úterý");
  const area = mustExist(cell.parentElement);
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => cell });
  const mouse = { pointerType: "mouse", pointerId: 1, isPrimary: true, button: 0, buttons: 1 };
  const start = () => fireEvent.pointerDown(source, mouse);
  const move = (x = 100) => fireEvent.pointerMove(source, { ...mouse, clientX: x, clientY: x });
  const end = () => fireEvent.pointerUp(source, { ...mouse, buttons: 0 });
  return {
    area,
    source,
    start,
    move,
    end,
    place,
    onCancel,
    onHint,
    click,
    update: (problem: string, warning = "") =>
      rerender(<Board problem={problem} warning={warning} />),
  };
}

it("rechecks availability on release and suppresses only the synthetic click following a drag", () => {
  const b = board();
  b.start();
  b.move(3);
  expect(screen.queryByText("ČJ")).toBeNull();
  b.move();
  act(() => vi.advanceTimersToNextFrame());
  expect(b.area.dataset.drop).toBe("ready");
  b.update("Obsazeno");
  b.end();
  expect(b.place).not.toHaveBeenCalled();
  expect(b.onCancel).toHaveBeenCalledOnce();
  expect(b.area).not.toHaveAttribute("data-drop");
  expect(screen.queryByText("ČJ")).toBeNull();
  fireEvent.click(b.source, { detail: 1 });
  expect(b.click).not.toHaveBeenCalled();
  fireEvent.click(b.source);
  expect(b.click).toHaveBeenCalledOnce();
});

it("scrolls both axes near the edge, distinguishes warnings and blocks conflicting drops", () => {
  const b = board();
  Object.defineProperties(b.area, {
    scrollHeight: { value: 500 },
    scrollWidth: { value: 500 },
    clientHeight: { value: 200 },
    clientWidth: { value: 200 },
  });
  b.area.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
  b.area.scrollBy = (options: ScrollToOptions | number = {}) => {
    if (typeof options !== "number") b.area.scrollLeft += options.left ?? 0;
  };
  b.update("Kolize");
  b.start();
  b.move(195);
  act(() => vi.advanceTimersToNextFrame());
  expect(b.area.dataset.drop).toBe("blocked");
  expect(b.area.scrollLeft).toBeGreaterThan(0);
  expect(b.area.scrollTop).toBeGreaterThan(0);
  expect(b.onHint).toHaveBeenCalledWith("Kolize");
  b.update("", "Dlouhý přesun");
  act(() => vi.advanceTimersToNextFrame());
  expect(b.area.dataset.drop).toBe("warning");
  b.end();
  expect(b.place).toHaveBeenCalledOnce();
});

it.each([
  "blur",
  "Escape",
  "pointercancel",
  "lostpointercapture",
  "pagehide",
])("clears a touch drag on %s and permits an immediate retry", (event) => {
  const b = board();
  const touch = { pointerType: "touch", pointerId: 2, isPrimary: true, button: 0 };
  fireEvent.pointerDown(screen.getByText("Přesunout"), touch);
  fireEvent.pointerMove(b.source, { ...touch, clientX: 80 });
  expect(screen.getByText("ČJ")).toBeVisible();
  if (event === "Escape") fireEvent.keyDown(b.source, { key: event });
  else fireEvent(window, new PointerEvent(event, touch));
  expect(b.onCancel).toHaveBeenCalledOnce();
  expect(screen.queryByText("ČJ")).toBeNull();
  b.start();
  b.move();
  b.end();
  expect(b.place).toHaveBeenCalledOnce();
});
