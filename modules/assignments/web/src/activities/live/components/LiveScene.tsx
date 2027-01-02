import type { ReactNode } from "react";

// pri zmene faze animuj jen novy obsah, aby se znovu nevytvarela predchozi otazka.
export function LiveScene({ phase, children }: { phase: string; children: ReactNode }) {
  return (
    <div className="live-scene">
      <div className="live-content" key={phase}>
        {children}
      </div>
    </div>
  );
}
