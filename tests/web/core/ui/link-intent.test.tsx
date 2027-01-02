import { useLinkIntent, useTouchIntent } from "@core/ui/navigation/useLinkIntent";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

const media = window.matchMedia;
const connection = Object.getOwnPropertyDescriptor(navigator, "connection");
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.matchMedia = media;
  if (connection) Object.defineProperty(navigator, "connection", connection);
  else Reflect.deleteProperty(navigator, "connection");
});

function setup() {
  vi.useFakeTimers();
  const prepare = vi.fn<(params: URLSearchParams) => void>();
  const disconnect = vi.fn();
  let visible!: (ratio: number) => void;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
        visible = (ratio) => callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  window.matchMedia = (query) => ({ matches: query === "(hover: none)" }) as MediaQueryList;
  function Menu() {
    useLinkIntent("/app/school", prepare);
    const ref = useTouchIntent("/app/school?q=2");
    return (
      <nav>
        <a data-app-link="" ref={ref} href="/app/school?q=2">
          <span>Třídy</span>
        </a>
        <a data-app-link="" href="https://outside.invalid/app/school?q=3">
          Externí
        </a>
        <a data-app-link="" href="/app/calendar">
          Kalendář
        </a>
      </nav>
    );
  }
  const { unmount } = render(<Menu />);
  const link = screen.getByRole("link", { name: "Třídy" });
  return { link, prepare, visible, unmount, disconnect };
}

it("prefetches a stationary touch target only after it stays visible long enough", () => {
  const { visible, prepare, disconnect } = setup();
  visible(1);
  vi.advanceTimersByTime(340);
  visible(0.7);
  vi.advanceTimersByTime(400);
  expect(prepare).not.toHaveBeenCalled();
  visible(0.75);
  vi.advanceTimersByTime(350);
  expect(prepare).toHaveBeenCalledOnce();
  expect(mustExist(prepare.mock.calls[0])[0].get("q")).toBe("2");
  expect(disconnect).toHaveBeenCalledOnce();
});

it("filters external, unrelated, touch hover and nested transitions but accepts keyboard focus", () => {
  const { link, prepare } = setup();
  fireEvent.focusIn(screen.getByText("Externí"));
  fireEvent.pointerDown(screen.getByText("Kalendář"));
  fireEvent.pointerOver(link, { pointerType: "touch" });
  fireEvent.focusIn(screen.getByText("Třídy"), { relatedTarget: link });
  vi.advanceTimersByTime(100);
  expect(prepare).not.toHaveBeenCalled();
  fireEvent.focusIn(screen.getByText("Třídy"));
  expect(prepare).toHaveBeenCalledOnce();
});

it.each([
  "offline",
  "hidden",
  "saving",
  "unmount",
  "left",
  "hover",
])("rechecks pending hover intent at dispatch (%s)", (mode) => {
  const { link, prepare, unmount } = setup();
  vi.spyOn(link, "matches").mockImplementation(
    (selector) => selector === ":hover" && mode !== "left",
  );
  fireEvent.pointerOver(link, { pointerType: "mouse" });
  vi.advanceTimersByTime(74);
  expect(prepare).not.toHaveBeenCalled();
  if (mode === "offline") vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  if (mode === "hidden") vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  if (mode === "saving")
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: { saveData: true },
    });
  if (mode === "unmount") unmount();
  vi.advanceTimersByTime(1);
  expect(prepare).toHaveBeenCalledTimes(mode === "hover" ? 1 : 0);
});
