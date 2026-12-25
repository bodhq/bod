import type { CSSProperties } from "react";

import { memo } from "react";

const planes = ["purple", "cyan", "mint", "lime"];

// pro dekoraci zive aktivity, nevyjadruj ji dulezite informace.
export const GlassStack = memo(function GlassStack() {
  return (
    <>
      <div className="ui-glass-band live-glass" aria-hidden="true" />
      <div className="live-stack" aria-hidden="true">
        <div className="live-camera">
          {planes.map((color, index) => {
            const depth = index * 2 - (planes.length - 1);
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
});
