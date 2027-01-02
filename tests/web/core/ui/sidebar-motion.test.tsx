import type { CSSProperties } from "react";

import { useSidebarMotion } from "@core/shell/hooks/useSidebarMotion";
import { playMotion } from "@core/ui/motion";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

const original = Object.getOwnPropertyDescriptor(Element.prototype, "animate");
const media = window.matchMedia;
afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.reduceMotion;
  window.matchMedia = media;
  if (original) Object.defineProperty(Element.prototype, "animate", original);
  else Reflect.deleteProperty(Element.prototype, "animate");
  vi.unstubAllGlobals();
});

function animations(linear = false) {
  vi.stubGlobal("CSS", { ...globalThis.CSS, supports: () => linear });
  const preference = Object.assign(new EventTarget(), { matches: false });
  window.matchMedia = () => preference as MediaQueryList;
  const remove = vi.spyOn(preference, "removeEventListener");
  const animate = vi.fn((frames: Keyframe[], options: KeyframeAnimationOptions) => {
    let settle!: () => void;
    const finished = new Promise<void>((resolve) => {
      settle = resolve;
    });
    return {
      frames,
      options,
      currentTime: 80,
      playState: "running",
      finished,
      finish: vi.fn(() => settle()),
      cancel: vi.fn(() => settle()),
    };
  });
  Object.defineProperty(Element.prototype, "animate", { configurable: true, value: animate });
  return {
    preference,
    remove,
    animate,
    parts: () => animate.mock.results.map((result) => result.value),
  };
}

function Shell({ collapsed = false, desktop = true }) {
  const ref = useSidebarMotion(collapsed, desktop);
  return (
    <div
      ref={ref}
      style={
        {
          "--bod-motion-sidebar": "0.4s",
          "--sidebar-copy-size": "200px",
          "--bod-layout-sidebar-collapsed": "60px",
          gridTemplateColumns: "110px 1fr",
        } as CSSProperties
      }
    >
      <aside className="app-sidebar">
        <div className="nav-group-heading" />
        <div className="nav-group-body">
          <div>
            <a href="/app">Přehled</a>
          </div>
        </div>
        <span className="sidebar-bell-label">
          <span className="ui-count-indicator" />
        </span>
        <span className="inbox-bell">
          <span className="ui-count-indicator" />
        </span>
      </aside>
      <main className="app-shell-content" />
    </div>
  );
}

it("reverses from the currently rendered width and cancels all previous tracks", () => {
  const { parts } = animations();
  const view = render(<Shell />);
  expect(parts()).toHaveLength(0);
  view.rerender(<Shell collapsed />);
  const closing = parts();
  expect(closing.length).toBeGreaterThan(4);
  for (const { frames, options } of closing) {
    expect(options.duration).toBe(400);
    for (const frame of frames) {
      if (frame.opacity !== undefined) {
        expect(frame.opacity).toBeGreaterThanOrEqual(0);
        expect(frame.opacity).toBeLessThanOrEqual(1 + Number.EPSILON);
      }
    }
  }
  view.rerender(<Shell />);
  for (const track of closing) expect(track.cancel).toHaveBeenCalledOnce();
  const opening = mustExist(parts()[closing.length]);
  expect(opening.frames[0]?.gridTemplateColumns).toContain("0.25 *");
  expect(opening.frames.at(-1)?.gridTemplateColumns).toContain("1 *");
});

it("avoids animating a breakpoint transition and finishes the entire group on reduced motion", async () => {
  const { preference, parts, remove } = animations(true);
  const view = render(<Shell desktop={false} />);
  view.rerender(<Shell collapsed />);
  expect(parts()).toHaveLength(0);
  view.rerender(<Shell />);
  expect(mustExist(parts()[0]).options.easing).toMatch(/^linear\(/);
  preference.matches = true;
  preference.dispatchEvent(new Event("change"));
  for (const track of parts()) expect(track.finish).toHaveBeenCalledOnce();
  await waitFor(() => expect(remove).toHaveBeenCalledOnce());
  const count = parts().length;
  view.rerender(<Shell collapsed />);
  expect(parts()).toHaveLength(count);
});

it("uses the control timing and stops active animation when the app preference changes", async () => {
  const { parts } = animations();
  const node = document.createElement("div");
  document.body.append(node);
  try {
    expect(playMotion(node, [], "control")).toBeUndefined();
    node.style.setProperty("--bod-motion-control", "135ms");
    node.style.setProperty("--bod-easing-exit", "ease-in");
    playMotion(node, [{ opacity: 1 }, { opacity: 0 }], "control", "exit");
    expect(mustExist(parts()[0]).options).toMatchObject({ duration: 135, easing: "ease-in" });
    document.documentElement.dataset.reduceMotion = "true";
    await waitFor(() => expect(mustExist(parts()[0]).finish).toHaveBeenCalledOnce());
    expect(playMotion(node, [], "control")).toBeUndefined();
  } finally {
    node.remove();
  }
});
