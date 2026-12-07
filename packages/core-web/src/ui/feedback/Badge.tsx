import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cn } from "../../utils";

export function Badge({
  tone = "neutral",
  variant = "soft",
  kind,
  className,
  icon,
  children,
  ...props
}: ComponentPropsWithoutRef<"span"> & {
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  variant?: "soft" | "plain";
  kind?: "date" | "time" | "group" | "room" | "person";
  icon?: ReactNode;
}) {
  return (
    <span
      {...props}
      title={props.title ?? (typeof children === "string" ? children : undefined)}
      className={cn("ui-badge", className)}
      data-tone={tone}
      data-variant={variant}
      data-kind={kind}
    >
      {icon && (
        <span className="ui-badge-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="ui-badge-label">{children}</span>
    </span>
  );
}

export function BadgeGroup({ className, ...props }: ComponentPropsWithoutRef<"span">) {
  return <span {...props} className={cn("ui-badge-group", className)} />;
}
