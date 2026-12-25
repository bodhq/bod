import type { ReactNode } from "react";

import { useGlassFocus } from "../hooks/useGlassFocus";

// pri zmene faze animuj jen novy obsah, aby se znovu nevytvarela predchozi otazka.
export function LiveScene({ phase, children }: { phase: string; children: ReactNode }) {
  const focus = useGlassFocus();
  return (
    <div className="live-scene">
      <div ref={focus} className="live-content" key={phase}>
        {children}
      </div>
    </div>
  );
}
