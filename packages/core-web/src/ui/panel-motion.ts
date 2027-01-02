import { type RefObject, useLayoutEffect, useRef } from "react";

import { motionDuration, motionReduced, respectMotionPreference } from "./motion";

// Poloha 0 je sbalený panel, rychlost je v délkách dráhy za sekundu.
export const samples = 36;

export function spring(
  position: number,
  velocity: number,
  target: number,
  duration: number,
  profile: "drawer" | "sidebar" = "drawer",
) {
  const span = duration / 1000;
  // Překryv zastaví přesně na hraně. Desktop má jeden mírný překmit.
  const damping = profile === "sidebar" ? 0.8 : 1;
  const frequency = 8 / span;
  const decay = damping * frequency;
  const wave = frequency * Math.sqrt(1 - damping * damping);
  const distance = position - target;
  const slope = velocity + decay * distance;
  function sample(seconds: number) {
    const envelope = Math.exp(-decay * seconds);
    const cosine = Math.cos(wave * seconds);
    const sine = wave ? Math.sin(wave * seconds) / wave : seconds;
    return {
      offset: envelope * (distance * cosine + slope * sine),
      speed: envelope * (velocity * cosine - (decay * slope + wave * wave * distance) * sine),
    };
  }
  // Odstraň zbytek dráhy i rychlosti plynule. Poslední snímek už nemusí doskočit.
  const { offset: end, speed: endSpeed } = sample(span);
  return (time: number) => {
    if (time >= duration) return { position: target, velocity: 0 };
    const { offset, speed } = sample(time / 1000);
    const t = time / duration;
    const correction = end * t * t * (3 - 2 * t) + endSpeed * span * t * t * (t - 1);
    const speedCorrection = (end * 6 * t * (1 - t)) / span + endSpeed * t * (3 * t - 2);
    return {
      position: target + offset - correction,
      velocity: speed - speedCorrection,
    };
  };
}

export type PanelTrack = [Element, (progress: number) => Keyframe];

function fade(progress: number) {
  const x = Math.max(0, Math.min(1, progress));
  return x * x * (3 - 2 * x);
}

// Panel a překrytý obsah se pohybují podle téže pružiny i při změně směru.
export function drawerTracks(
  panel: Element,
  content: Element,
  shade: Element,
  side: "left" | "right",
): PanelTrack[] {
  const left = side === "left";
  const inset = left ? Number.parseFloat(getComputedStyle(panel).marginLeft) || 0 : 0;
  return [
    [
      panel,
      (progress) => ({
        opacity: fade(progress / 0.8),
        transform: `translateX(calc(${(left ? -100 : 100) * (1 - progress)}% - ${inset * (1 - progress)}px))`,
      }),
    ],
    [content, (progress) => ({ opacity: 1 - progress / 2 })],
    [
      shade,
      (progress) => ({
        transform: `translateX(${(left ? -100 : 100) * (1 - progress)}%)`,
      }),
    ],
  ];
}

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
    const now = element.ownerDocument.timeline.currentTime;
    if (now !== null) for (const part of parts) part.startTime = now;
    respectMotionPreference(element.ownerDocument, parts);
    return () => {
      state.current = { ...at(Number(clock.currentTime ?? 0)), resolve };
      for (const part of parts) part.cancel();
    };
  }, [root, target, resolve]);
}
