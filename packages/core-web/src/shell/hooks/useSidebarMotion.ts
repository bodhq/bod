import { useLayoutEffect, useRef } from "react";

import { motionDuration, motionReduced, respectMotionPreference } from "../../ui/motion";

// kriticky tlumena pruzina bez odskoku, poloha 0 je sbaleny panel
const samples = 36;

function spring(position: number, velocity: number, target: number, duration: number) {
  const frequency = 9000 / duration;
  const distance = position - target;
  const slope = velocity + frequency * distance;
  return (time: number) => {
    if (time >= duration) return { position: target, velocity: 0 };
    const seconds = time / 1000;
    const decay = Math.exp(-frequency * seconds);
    return {
      position: target + (distance + slope * seconds) * decay,
      velocity: (velocity - frequency * slope * seconds) * decay,
    };
  };
}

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
    const at = spring(start.position, start.velocity, target, duration);
    const values = Array.from(
      { length: samples + 1 },
      (_, i) => at((i * duration) / samples).position,
    );
    // pracovni plocha dostane cilovou sirku jednou, menime pouze jeji polohu
    const track = workspace.animate(
      values.map((value) => ({
        transform: `translateX(calc(${value - target} * var(--sidebar-copy-size)))`,
      })),
      duration,
    );
    const panel = rail.animate(
      values.map((value) => ({
        width: `calc(var(--bod-layout-sidebar-collapsed) + ${value} * var(--sidebar-copy-size) - 2 * var(--rail-inset))`,
      })),
      duration,
    );
    const parts: Animation[] = [panel];
    const animate = (selector: string, keyframe: (value: number) => Keyframe) => {
      const frames = values.map(keyframe);
      for (const element of rail.querySelectorAll(selector))
        parts.push(element.animate(frames, duration));
    };
    const opacity = (value: number) => Math.max(0, (value - 0.42) / 0.58);
    animate(".nav-group-heading", (value) => ({
      gridTemplateRows: `${value}fr`,
      opacity: opacity(value),
    }));
    animate(
      ".sidebar-home, .sidebar-search .nav-label, a.nav-link .nav-label, .ui-profile-preview-copy",
      (value) => ({ opacity: opacity(value) }),
    );
    if (rail.querySelector(".sidebar-notifications")) {
      animate(".sidebar-user", (value) => ({
        paddingBlockStart: `calc(${1 - value} * (var(--bod-layout-touch) + var(--nav-gap)))`,
      }));
      animate(".sidebar-account", (value) => ({
        marginInlineEnd: `calc(${value} * var(--account-tools-width))`,
      }));
      animate(".sidebar-notifications", (value) => ({
        transform: `translateY(calc(-50% - ${1 - value} * (50% + var(--nav-gap) + var(--sidebar-end-row) / 2)))`,
      }));
    }

    // pri zmene smeru necekame na dalsi snimek pro spusteni kazde casti
    const now = shell.ownerDocument.timeline.currentTime;
    if (now !== null) {
      track.startTime = now;
      for (const animation of parts) animation.startTime = now;
    }

    respectMotionPreference(shell.ownerDocument, [track, ...parts]);
    return () => {
      // webkit muze vykreslit jiny snimek nez udava currentTime
      const current = at(Number(track.currentTime ?? 0));
      const x =
        track.playState === "running" && workspace.isConnected
          ? workspace.getBoundingClientRect().left
          : undefined;
      track.cancel();
      if (x !== undefined) {
        const travel = Number.parseFloat(
          getComputedStyle(shell).getPropertyValue("--sidebar-copy-size"),
        );
        if (travel > 0)
          current.position = target + (x - workspace.getBoundingClientRect().left) / travel;
      }
      state.current = { ...current, desktop };
      for (const animation of parts) animation.cancel();
    };
  }, [target, desktop]);
  return frame;
}
