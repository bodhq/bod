import type { ComponentPropsWithoutRef } from "react";

import { CheckCircle2, Circle, CircleAlert, Info, TriangleAlert } from "lucide-react";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";
import { kindIcons } from "../value-icons";

const statusIcons = {
  neutral: Circle,
  success: CheckCircle2,
  warning: TriangleAlert,
  danger: CircleAlert,
  info: Info,
};

export type BadgeKind = keyof typeof kindIcons | "status";

// pro doplnkovou vlastnost objektu, napr. roli nebo omezeni pristupu.
// cas, misto, osobu a stav urcujici dalsi krok vypis pres ValueText.
// v jednom radku nemichej stitky s beznymi hodnotami. v tabulce pouzij text.
export function Badge({
  title,
  tone = "neutral",
  variant = "soft",
  kind,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<"span"> & {
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  variant?: "soft" | "plain";
  kind?: BadgeKind;
}) {
  const resolvedKind = kind ?? (tone === "neutral" ? "label" : "status");
  const Icon = resolvedKind === "status" ? statusIcons[tone] : kindIcons[resolvedKind];
  return (
    <Tooltip label={title ?? (typeof children === "string" ? children : undefined)}>
      <span
        {...props}
        className={cn("ui-badge", className)}
        data-tone={tone}
        data-variant={variant}
        data-kind={resolvedKind}
      >
        <span className="ui-badge-icon" aria-hidden="true">
          <Icon />
        </span>
        <span className="ui-badge-label">{children}</span>
      </span>
    </Tooltip>
  );
}

// pro souvisejici stitky jednoho objektu, pro bezne hodnoty pouzij ValueGroup.
export function BadgeGroup({ className, ...props }: ComponentPropsWithoutRef<"span">) {
  return <span {...props} className={cn("ui-badge-group", className)} />;
}
