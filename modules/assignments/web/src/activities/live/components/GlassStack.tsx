import type { CSSProperties } from "react";

const planes = ["purple", "purple", "cyan", "cyan", "mint", "mint", "lime", "lime"];

export function GlassStack() {
  return (
    <>
      <div className="ui-glass-band live-glass" aria-hidden="true" />
      <div className="live-stack" aria-hidden="true">
        <div className="live-camera">
          {planes.map((color, index) => {
            const depth = index - 3.5;
            return (
              <div
                key={depth}
                className="live-plane"
                style={{ "--depth": depth, "--tint": `var(--swatch-${color})` } as CSSProperties}
              />
            );
          })}
        </div>
      </div>
    </>
  );
}
