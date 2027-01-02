import { usePanelMotion } from "@core/ui/panel-motion";
import {
  detailMotion,
  directoryMotion,
  drawerMotion,
} from "@modules/communication/workspace/panel-motion";
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

it("reveals the directory and detail from opposite edges without fading the grid", () => {
  const layout = document.createElement("div");
  layout.className = "ui-master-detail";
  expect(directoryMotion(layout)).toEqual([]);
  expect(drawerMotion(layout)).toEqual([]);
  layout.innerHTML =
    '<aside class="ui-master-detail-navigation"><div class="communication-directory"><div class="communication-directory-body"></div></div></aside><div class="communication-context-panel"><div class="communication-context-content"></div></div><div class="communication-thread"></div><div class="communication-context-dismiss"><div class="ui-drawer-shade"></div></div>';
  for (const resolve of [detailMotion, directoryMotion]) {
    const tracks = resolve(layout);
    const frames = (p: number) => tracks.map(([, frame]) => frame(p));
    expect(frames(0)).toMatchObject([
      { columnGap: expect.stringContaining("* 0") },
      { opacity: 0 },
      { opacity: 0 },
    ]);
    expect(frames(1)).toMatchObject([
      { gridTemplateColumns: expect.stringContaining("1fr") },
      { opacity: 1 },
      { opacity: 1 },
    ]);
    expect(frames(0.5)[1]?.clipPath).toContain(
      resolve === detailMotion ? "0 50% 0 0" : "0 0 0 50%",
    );
    expect(frames(0.5)[2]?.["--chat-reveal"]).toContain(
      resolve === detailMotion ? "to left" : "to right",
    );
  }
  expect(drawerMotion(layout).map(([, frame]) => frame(0.5))).toMatchObject([
    { transform: expect.stringContaining("50%") },
    { opacity: 0.75 },
    { transform: "translateX(50%)" },
  ]);
});

it("reverses an active drawer from the actual playback time and cancels both animations", () => {
  const node = document.createElement("div");
  node.style.setProperty("--bod-motion-sidebar", "300ms");
  const root = { current: node };
  const cancel = vi.fn();
  const animate = vi.fn((frames: Keyframe[]) => ({
    frames,
    currentTime: 90,
    startTime: 0,
    finished: Promise.resolve(),
    cancel,
  }));
  Object.defineProperty(node, "animate", { value: animate });
  const timeline = Object.getOwnPropertyDescriptor(document, "timeline");
  Object.defineProperty(document, "timeline", { configurable: true, value: { currentTime: 42 } });
  const tracks = () => [
    [node, (progress: number) => ({ opacity: progress })] as [Element, (p: number) => Keyframe],
  ];
  try {
    const { rerender, unmount } = renderHook(
      (open: boolean) => usePanelMotion(root, open, tracks),
      { initialProps: false },
    );
    rerender(true);
    rerender(false);
    expect(cancel).toHaveBeenCalledOnce();
    const reverse = animate.mock.results[1]?.value;
    expect(reverse.startTime).toBe(42);
    expect(reverse.frames[0].opacity).toBeGreaterThan(0);
    expect(reverse.frames[0].opacity).toBeLessThan(1);
    expect(reverse.frames.at(-1).opacity).toBe(0);
    unmount();
    expect(cancel).toHaveBeenCalledTimes(2);
  } finally {
    if (timeline) Object.defineProperty(document, "timeline", timeline);
    else Reflect.deleteProperty(document, "timeline");
  }
});
