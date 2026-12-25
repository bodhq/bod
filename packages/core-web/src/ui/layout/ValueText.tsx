import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";

// hodnota je text bez geometrie stitku, semanticky ton zustava citelny i bez barvy
export function ValueText({
  title,
  tone,
  icon,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<"span"> & {
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  icon?: ReactNode;
}) {
  return (
    <Tooltip label={title}>
      <span {...props} className={cn("ui-value-text", className)} data-tone={tone}>
        {icon && <span aria-hidden="true">{icon}</span>}
        {children}
      </span>
    </Tooltip>
  );
}

export function ValueGroup({ className, ...props }: ComponentPropsWithoutRef<"span">) {
  return <span {...props} className={cn("ui-value-group", className)} />;
}
