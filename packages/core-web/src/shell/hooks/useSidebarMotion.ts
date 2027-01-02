import { useLayoutEffect, useRef } from "react";

import { motionDuration, motionReduced, respectMotionPreference } from "../../ui/motion";
import { samples, spring } from "../../ui/panel-motion";

export function useSidebarMotion(collapsed: boolean, desktop: boolean) {
  const frame = useRef<HTMLDivElement>(null);
  const target = collapsed ? 0 : 1;
  const state = useRef({ position: target, velocity: 0, desktop });

  useLayoutEffect(() => {
    const shell = frame.current;
    const rail = shell?.querySelector<HTMLElement>(":scope > .app-sidebar");
    const workspace = shell?.querySelector<HTMLElement>(":scope > .app-shell-content");
    const start = state.current;
    state.current = { position: target, velocity: 0, desktop };
    if (
      !shell ||
      !rail ||
      !workspace ||
      !desktop ||
      !start.desktop ||
      motionReduced(shell.ownerDocument) ||
      typeof shell.animate !== "function" ||
      (start.position === target && !start.velocity)
    )
      return;

    // vsechny casti sdileji stejny prubeh, bez mereni rozlozeni v jednotlivych snimcich
    const duration = motionDuration(getComputedStyle(shell), "sidebar");
    if (!duration) return;
    const at = spring(start.position, start.velocity, target, duration, "sidebar");
    const values = Array.from(
      { length: samples + 1 },
      (_, i) => at((i * duration) / samples).position,
    );
    // Křivku sdílí celá skupina. Prohlížeč interpoluje jen dva krajní stavy.
    const timings = (points: number[]) =>
      CSS.supports("animation-timing-function", "linear(0, 1)")
        ? { frames: [0, 1], options: { duration, easing: `linear(${points.join(",")})` } }
        : { frames: points, options: { duration } };
    const movement = timings(values);
    // Překmit patří jen šířce. Nadpisy a počítadla už v krajní poloze stojí.
    const bounded = values.map((value) => Math.max(0, Math.min(1, value)));
    const groups = timings(bounded);
    const labels = timings(
      bounded.map((value) => {
        const t = Math.max(0, Math.min(1, (value - 0.35) / 0.65));
        return t * t * (3 - 2 * t);
      }),
    );
    const track = shell.animate(
      movement.frames.map((value) => ({
        gridTemplateColumns: `calc(var(--bod-layout-sidebar-collapsed) + ${value} * var(--sidebar-copy-size)) minmax(0, 1fr)`,
      })),
      movement.options,
    );
    const parts: Animation[] = [track];
    const animate = (selector: string, keyframe: (value: number) => Keyframe, timing = groups) => {
      const frames = timing.frames.map(keyframe);
      for (const element of rail.querySelectorAll(selector))
        parts.push(element.animate(frames, timing.options));
    };
    animate(".nav-group-heading", (value) => ({ gridTemplateRows: `${value}fr` }));
    animate(".nav-group-body > div > :first-child", (value) => ({
      marginBlockStart: `calc(${value} * var(--nav-gap))`,
    }));
    animate(
      ".nav-group-heading, .sidebar-home, .sidebar-search .nav-label, a.nav-link .nav-label, .sidebar-bell-label, .ui-profile-preview-copy",
      (opacity) => ({ opacity }),
      labels,
    );
    // Počet u textu mizí dřív, než ho začne zakrývat pravá hrana.
    animate(
      ".sidebar-bell-label > .ui-count-indicator",
      (opacity) => ({ opacity }),
      timings(bounded.map((value) => Math.max(0, (value - 0.82) / 0.18))),
    );
    animate(
      ".inbox-bell > .ui-count-indicator",
      (opacity) => ({ opacity }),
      timings(bounded.map((value) => Math.max(0, 1 - value / 0.6))),
    );
    // Prohlížeč spustí celou skupinu v příštím snímku, až bude rozložení připravené.
    respectMotionPreference(shell.ownerDocument, parts);
    return () => {
      const current = at(Number(track.currentTime ?? 0));
      if (track.playState === "running" && workspace.isConnected) {
        const style = getComputedStyle(shell);
        const travel = Number.parseFloat(style.getPropertyValue("--sidebar-copy-size"));
        const collapsedWidth = Number.parseFloat(
          style.getPropertyValue("--bod-layout-sidebar-collapsed"),
        );
        const width = Number.parseFloat(style.gridTemplateColumns);
        if (travel > 0 && Number.isFinite(width) && Number.isFinite(collapsedWidth))
          current.position = (width - collapsedWidth) / travel;
      }
      state.current = { ...current, desktop };
      for (const animation of parts) animation.cancel();
    };
  }, [target, desktop]);
  return frame;
}
