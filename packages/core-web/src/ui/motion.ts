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
