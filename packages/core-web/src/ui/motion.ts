export function motionReduced(root: Document = document) {
  return (
    root.documentElement.dataset.reduceMotion === "true" ||
    !!root.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

type Timing = "instant" | "fast" | "control" | "surface" | "sidebar" | "spatial";
type Easing = "enter" | "exit" | "settle";

export function playMotion(
  element: HTMLElement,
  frames: Keyframe[],
  timing: Timing,
  curve: Easing = "enter",
) {
  if (typeof element.animate !== "function" || motionReduced(element.ownerDocument)) return;
  const style = getComputedStyle(element);
  const time = style.getPropertyValue(`--bod-motion-${timing}`).trim();
  const duration = Number.parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);
  if (!(duration > 0)) return;
  const easing = style.getPropertyValue(`--bod-easing-${curve}`).trim();
  return element.animate(frames, { duration, easing });
}

// pri zmene agendy se neposouva rolovaci plocha ani pevne ovladace
export function playContentMotion(
  element: HTMLElement,
  direction: -1 | 0 | 1 = 0,
  timing: "control" | "surface" = "control",
) {
  const offset = timing === "surface" ? 10 : 6;
  const motion = playMotion(
    element,
    direction
      ? [
          { opacity: 0.84, translate: `${direction * offset}px 0` },
          { opacity: 1, translate: "none" },
        ]
      : [{ opacity: 0.86 }, { opacity: 1 }],
    timing,
  );
  return () => motion?.cancel();
}
