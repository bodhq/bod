import type { ReactNode } from "react";

import { cn } from "../../utils";
import { Panel } from "../layout/Panel";
import { GlassBand } from "./GlassBand";

// pro uvod prehledu s ovladanim. do bezneho oddilu patri samotny PanelHeader.
export function BrandHeader({
  heading,
  children,
  aside,
  className,
  glass = true,
  compact = false,
  inline = false,
}: {
  heading: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
  className?: string;
  glass?: boolean;
  compact?: boolean;
  inline?: boolean;
}) {
  return (
    <Panel
      as="div"
      className={cn("ui-brand-header", className)}
      data-compact={compact}
      data-inline={inline || undefined}
    >
      {glass && <GlassBand />}
      <div className="ui-brand-intro">
        {heading}
        {children}
      </div>
      {aside}
    </Panel>
  );
}
