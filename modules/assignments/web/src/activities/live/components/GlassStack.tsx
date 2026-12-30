import { GlassBand } from "@bod/core";
import { type CSSProperties, memo } from "react";

// Osm rovnoběžných řezů. Střed zůstává volný pro symbol nebo odpočet.
export const GlassStack = memo(function GlassStack() {
  return (
    <div className="live-stack" aria-hidden="true">
      <GlassBand projection />
      <div className="live-camera">
        {[-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5].map((depth) => (
          <span key={depth} style={{ "--depth": depth } as CSSProperties} />
        ))}
      </div>
    </div>
  );
});
