import { type RefObject, useLayoutEffect, useState } from "react";

// fokus se vraci hned, neaktivni obsah zustava jen do konce prechodu
export function useOverlayPresence<T extends boolean | Record<string, unknown> | null>(
  ref: RefObject<HTMLElement | null>,
  value: T,
) {
  const [present, setPresent] = useState(value);
  useLayoutEffect(() => {
    if (value) {
      setPresent(value);
      return;
    }
    if (!present) return;
    const transitions = ref.current
      ?.getAnimations?.()
      .filter((animation) => "transitionProperty" in animation);
    if (!transitions?.length) {
      setPresent(value);
      return;
    }
    let cancelled = false;
    void Promise.allSettled(transitions.map((animation) => animation.finished)).then(() => {
      if (!cancelled) setPresent(value);
    });
    return () => {
      cancelled = true;
    };
  }, [ref, value, present]);
  return value || present;
}
