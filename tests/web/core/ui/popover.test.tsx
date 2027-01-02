import { contextSurface } from "@core/ui/overlays/context-menu";
import { Popover } from "@core/ui/overlays/Popover";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// jsdom supplies neither layout nor native popover transitions.
function setup(detail = false) {
  const viewport = Object.assign(new EventTarget(), {
    offsetLeft: 20,
    offsetTop: 10,
    width: 400,
    height: 500,
  });
  vi.stubGlobal("visualViewport", viewport);
  const { container } = render(
    <div {...contextSurface}>
      <Popover
        label="Nabídka"
        contextual
        lazy
        size={detail ? "detail" : "default"}
        trigger={(props) => <button {...props}>Otevřít</button>}
      >
        {(close) => (
          <button type="button" onClick={close}>
            Zavřít
          </button>
        )}
      </Popover>
    </div>,
  );
  const button = screen.getByText("Otevřít");
  const panel = mustExist(container.querySelector<HTMLElement>("[popover]"));
  panel.style.cssText = "--popup-inset: 10px; --popup-gap: 8px; --bod-safe-left: 32px";
  Object.defineProperties(panel, { offsetWidth: { value: 160 }, offsetHeight: { value: 100 } });
  let rect = new DOMRect(80, 60, 40, 30);
  const visible = vi
    .spyOn(button, "getClientRects")
    .mockReturnValue(Object.assign([rect], { item: () => rect }));
  vi.spyOn(button, "getBoundingClientRect").mockImplementation(() => rect);
  let open = false;
  const matches = panel.matches.bind(panel);
  vi.spyOn(panel, "matches").mockImplementation((selector) =>
    selector === ":popover-open" ? open : matches(selector),
  );
  function toggle(newState: "open" | "closed") {
    fireEvent(panel, Object.assign(new Event("beforetoggle"), { newState }));
    open = newState === "open";
    fireEvent(panel, Object.assign(new Event("toggle"), { newState }));
  }
  panel.showPopover = () => toggle("open");
  panel.hidePopover = vi.fn(() => toggle("closed"));
  return {
    button,
    panel,
    visible,
    move: (x: number, y: number) => {
      rect = new DOMRect(x, y, 40, 30);
    },
  };
}

it.each([
  [80, 60, "right", "128px", "60px"],
  [360, 490, "left", "192px", "400px"],
  [-50, 0, "right", "52px", "20px"],
])("positions lesson details at %i,%i inside safe viewport edges", (x, y, side, left, top) => {
  const { move, panel } = setup(true);
  move(x, y);
  panel.showPopover();
  expect(panel.dataset.side).toBe(side);
  expect(panel.style.left).toBe(left);
  expect(panel.style.top).toBe(top);
  expect(panel.style.getPropertyValue("--popup-width")).toBe("358px");
});

it("repositions on scroll, closes when the anchor disappears and restores focus", async () => {
  const { button, move, panel, visible } = setup();
  expect(screen.queryByText("Zavřít")).toBeNull();
  panel.showPopover();
  expect(button).toHaveAttribute("aria-expanded", "true");
  expect(panel.dataset.side).toBe("bottom");
  expect(panel.style.top).toBe("98px");
  move(390, 470);
  fireEvent.scroll(document);
  await waitFor(() => expect(panel.dataset.side).toBe("top"));
  expect(panel.style.left).toBe("250px");
  visible.mockReturnValue(Object.assign([], { item: () => null }));
  fireEvent.resize(window);
  await waitFor(() => expect(button).toHaveAttribute("aria-expanded", "false"));
  expect(button).toHaveFocus();
});

it("moves an open context menu without closing it on internal scrolling", () => {
  const { button, panel } = setup();
  fireEvent.contextMenu(button, { clientX: 390, clientY: 100 });
  expect(panel).toHaveAttribute("data-context-open");
  expect(panel.style.left).toBe("230px");
  fireEvent.contextMenu(button, { clientX: 60, clientY: 70 });
  expect(panel.style.left).toBe("60px");
  fireEvent.scroll(panel);
  expect(panel.hidePopover).not.toHaveBeenCalled();
  fireEvent.scroll(document);
  expect(panel.hidePopover).toHaveBeenCalledOnce();
  expect(button).toHaveAttribute("aria-expanded", "false");
});
