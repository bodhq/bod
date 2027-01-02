import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cn } from "../../utils";

// pro svisly tok obsahu bez vlastni plochy. pro oddil s nadpisem pouzij Panel.
// mezery respektuji hustotu z nastaveni i pri zalomeni textu.
export function Stack({
  spacing = "section",
  className,
  ...props
}: ComponentPropsWithoutRef<"div"> & { spacing?: "section" | "compact" | "related" | "label" }) {
  return (
    <div
      {...props}
      className={cn("ui-stack", className)}
      data-compact={spacing === "compact" || undefined}
      data-spacing={spacing === "related" || spacing === "label" ? spacing : undefined}
    />
  );
}

// pro kratke skupiny hodnot na radku, pri nedostatku mista se zalomi. pro akce pouzij PanelToolbar.
export function Inline({
  as: Element = "div",
  spread,
  spacing = "normal",
  children,
}: {
  as?: "div" | "span";
  spread?: boolean;
  spacing?: "normal" | "wide";
  children: ReactNode;
}) {
  return (
    <Element
      className={cn(
        "flex min-w-0 flex-wrap items-center",
        spread && "justify-between",
        spacing === "wide" ? "gap-x-(--bod-space-3) gap-y-(--bod-space-1)" : "gap-(--bod-space-2)",
      )}
    >
      {children}
    </Element>
  );
}

// pro doplnujici text u obsahu. napovedu pole pripoj pres Field, stav zaznamu pres ValueText.
export function SupportingText({
  as: Element = "p",
  tone = "muted",
  className,
  ...props
}: ComponentPropsWithoutRef<"p"> & { as?: "p" | "span" | "div"; tone?: "muted" | "warning" }) {
  return (
    <Element
      {...props}
      className={cn(
        "text-xs leading-(--leading-copy) font-normal",
        tone === "warning" ? "text-warning" : "text-muted-foreground",
        className,
      )}
    />
  );
}
