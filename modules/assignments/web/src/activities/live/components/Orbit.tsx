import { Logo } from "@bod/core";
import { Check, Clock3, X } from "lucide-react";

import { GlassStack } from "./GlassStack";

type Mood = "ready" | "locked" | "thinking" | "hit" | "miss" | "completed";

// pro vizual pripojeni k aktivite, pokyny zachovej i v textu.
export function JoinVisual() {
  return (
    <div className="live-join-visual">
      <GlassStack />
      <Orbit mood="ready" />
    </div>
  );
}

// pro doprovodny stav aktivity, vysledek vyjadri i textove.
export function Orbit({ mood, number }: { mood: Mood; number?: number }) {
  const Icon = mood === "thinking" ? Clock3 : mood === "miss" ? X : Check;
  return (
    <div className="live-orbit" data-mood={mood} data-number={number} aria-hidden={!number}>
      {number && (
        <svg viewBox="-60 -60 120 120" className="live-lens" aria-hidden="true">
          <circle className="live-sweep" r="54" pathLength="1" fill="none" />
        </svg>
      )}
      {mood === "hit" && <span className="live-ripple" aria-hidden="true" />}
      {number ? (
        <strong key={number}>{number}</strong>
      ) : mood === "ready" || mood === "completed" ? (
        <Logo className="live-signature" />
      ) : (
        <Icon className="live-symbol" />
      )}
    </div>
  );
}
