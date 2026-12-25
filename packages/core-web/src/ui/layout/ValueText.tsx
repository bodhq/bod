import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";
import { kindIcons } from "../value-icons";

// pro fakta a stav v detailu, seznamu i tabulce. emphasis zvyrazni stav urcujici dalsi krok.
// pro bezny udaj vyber kind, vlastni icon patri specificke vizualizaci agendy.
export function ValueText({
  title,
  tone,
  icon,
  kind,
  emphasis,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<"span"> & {
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  icon?: ReactNode;
  kind?: keyof typeof kindIcons;
  emphasis?: boolean;
}) {
  const Icon = kind && kindIcons[kind];
  const leading = Icon ? <Icon /> : icon;
  return (
    <Tooltip label={title}>
      <span
        {...props}
        className={cn("ui-value-text", className)}
        data-with-icon={!!leading || undefined}
        data-tone={tone}
        data-emphasis={emphasis || undefined}
      >
        {leading ? (
          <>
            <span className="ui-value-icon" aria-hidden="true">
              {leading}
            </span>
            <span>{children}</span>
          </>
        ) : (
          children
        )}
      </span>
    </Tooltip>
  );
}

// pro nekolik souvisejicich hodnot, sadu stitku s ikonami vloz do BadgeGroup.
export function ValueGroup({ className, ...props }: ComponentPropsWithoutRef<"span">) {
  return <span {...props} className={cn("ui-value-group", className)} />;
}
