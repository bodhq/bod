import type { ReactNode } from "react";

import { playMotion } from "@bod/core";
import { useLayoutEffect, useRef, useState } from "react";

import { useGlassFocus } from "../hooks/useGlassFocus";

type Frame = { phase: string; children: ReactNode };

export function LiveScene({ phase, children }: Frame) {
  const { focus, lastTop } = useGlassFocus();
  const current = useRef<Frame>({ phase, children });
  const [leaving, setLeaving] = useState<Frame & { top: number }>();
  const exit = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (current.current.phase !== phase) {
      setLeaving({ ...current.current, top: lastTop.current });
    }
    current.current = { phase, children };
  }, [phase, children, lastTop]);

  useLayoutEffect(() => {
    if (!leaving || !exit.current) return;
    const animation = playMotion(
      exit.current,
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "translateY(-0.25rem) scale(0.99)" },
      ],
      "control",
      "enter",
    );
    if (!animation) {
      setLeaving(undefined);
      return;
    }
    animation.effect?.updateTiming({ fill: "forwards" });
    animation.onfinish = () => setLeaving(undefined);
    return () => animation.cancel();
  }, [leaving]);

  return (
    <>
      {leaving && (
        <div
          ref={exit}
          style={{ top: leaving.top }}
          className="live-content live-leaving"
          inert
          aria-hidden="true"
        >
          {leaving.children}
        </div>
      )}
      <div className="live-scene">
        <div ref={focus} className="live-content" key={phase}>
          {children}
        </div>
      </div>
    </>
  );
}
