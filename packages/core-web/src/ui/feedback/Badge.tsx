import type { ComponentPropsWithoutRef } from "react";

import { CheckCircle2, CircleAlert, Info, TriangleAlert } from "lucide-react";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";
import { kindIcons } from "../value-icons";

const statusIcons = {
  neutral: kindIcons.label,
  success: CheckCircle2,
  warning: TriangleAlert,
  danger: CircleAlert,
  info: Info,
};

export type BadgeKind = keyof typeof kindIcons | "status";

// pro kratky stav zaznamu pouzij kind="status", pro roli nebo zamek jejich vlastni kind.
// stitek patri k nazvu nebo do vyhrazeneho sloupce. na huste plose pouzij variant="plain".
// pocty, casy a osoby patri do ValueText, pokyny pro celou obrazovku do InlineNotice.
// ikonu pred textem urcuje komponenta. do obsahu vkladej pouze text.
export function Badge({
  title,
  tone = "neutral",
  variant = "soft",
  kind,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<"span"> & {
  tone?: keyof typeof statusIcons;
  variant?: "soft" | "plain";
  kind?: BadgeKind;
}) {
  if (children == null || typeof children === "boolean" || children === "") return null;
  const resolvedKind = kind ?? (tone === "neutral" ? "label" : "status");
  const Icon = resolvedKind === "status" ? statusIcons[tone] : kindIcons[resolvedKind];
  return (
    <Tooltip label={title === children ? undefined : title}>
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
