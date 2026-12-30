import { type RefObject, useLayoutEffect, useRef } from "react";

import { motionDuration, motionReduced, respectMotionPreference } from "./motion";

// kriticky tlumena pruzina bez odskoku, poloha 0 je sbaleny panel
export const samples = 36;

export function spring(position: number, velocity: number, target: number, duration: number) {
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

export type PanelTrack = [Element, (progress: number) => Keyframe];
type ResolveTracks = (root: HTMLElement) => PanelTrack[];

// Cílové rozložení určuje CSS. Při obrácení směru navážeme na rozběhnutou pružinu.
export function usePanelMotion(
  root: RefObject<HTMLElement | null>,
  open: boolean,
  resolve: ResolveTracks,
) {
  const target = open ? 1 : 0;
  const state = useRef({ position: target, velocity: 0, resolve });
  useLayoutEffect(() => {
    const element = root.current;
    const start = state.current;
    state.current = { position: target, velocity: 0, resolve };
    if (
      !element ||
      start.resolve !== resolve ||
      (start.position === target && !start.velocity) ||
      !element.animate ||
      motionReduced(element.ownerDocument)
    )
      return;
    const duration = motionDuration(getComputedStyle(element), "sidebar");
    if (!duration) return;
    const at = spring(start.position, start.velocity, target, duration);
    const values = Array.from(
      { length: samples + 1 },
      (_, index) => at((duration * index) / samples).position,
    );
    const parts = resolve(element).map(([node, frame]) =>
      node.animate(values.map(frame), duration),
    );
    const clock = parts[0];
    if (!clock) return;
    respectMotionPreference(element.ownerDocument, parts);
    return () => {
      state.current = { ...at(Number(clock.currentTime ?? 0)), resolve };
      for (const part of parts) part.cancel();
    };
  }, [root, target, resolve]);
}
