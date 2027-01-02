export function motionReduced(root: Document = document) {
  return (
    root.documentElement.dataset.reduceMotion === "true" ||
    !!root.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

type Timing = "instant" | "fast" | "control" | "surface" | "sidebar" | "spatial";
type Easing = "enter" | "exit" | "settle" | "glide";

export function motionDuration(style: CSSStyleDeclaration, timing: Timing) {
  const time = style.getPropertyValue(`--bod-motion-${timing}`).trim();
  const duration = Number.parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);
  return Number.isFinite(duration) && duration > 0 ? duration : 0;
}

// css neukonci jiz bezici web animations. jeden pozorovatel obslouzi i soubeh hodin.
const running = new WeakMap<Document, { group: Set<Animation>; release: () => void }>();

export function respectMotionPreference(root: Document, animations: Animation[]) {
  const view = root.defaultView;
  if (!view || !animations.length) return;
  let active = running.get(root);
  if (!active) {
    const group = new Set<Animation>();
    const media = view.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (!motionReduced(root)) return;
      for (const animation of group) {
        if (animation.playState === "running") animation.finish();
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(root.documentElement, { attributeFilter: ["data-reduce-motion"] });
    media.addEventListener("change", sync);
    const release = () => {
      if (group.size) return;
      observer.disconnect();
      media.removeEventListener("change", sync);
      running.delete(root);
    };
    active = { group, release };
    running.set(root, active);
  }
  const { group, release } = active;
  for (const animation of animations) {
    group.add(animation);
    const done = () => {
      group.delete(animation);
      release();
    };
    void animation.finished.then(done, done);
  }
}

export function playMotion(
  element: HTMLElement,
  frames: Keyframe[],
  timing: Timing,
  curve: Easing = "enter",
) {
  if (typeof element.animate !== "function" || motionReduced(element.ownerDocument)) return;
  const style = getComputedStyle(element);
  const duration = motionDuration(style, timing);
  if (!duration) return;
  const easing = style.getPropertyValue(`--bod-easing-${curve}`).trim();
  const animation = element.animate(frames, { duration, easing });
  respectMotionPreference(element.ownerDocument, [animation]);
  return animation;
}
