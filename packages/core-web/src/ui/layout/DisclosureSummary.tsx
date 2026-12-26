import type { ComponentPropsWithRef } from "react";

import { cn } from "../../utils";

// pro popisek rozbalitelneho oddilu, pro odkaz na stranku pouzij NavigationLink.
export function DisclosureSummary({
  children,
  className,
  tabIndex = 0,
  ...props
}: ComponentPropsWithRef<"summary">) {
  return (
    <summary {...props} tabIndex={tabIndex} className={cn("ui-disclosure-summary", className)}>
      <DisclosureLabel>{children}</DisclosureLabel>
    </summary>
  );
}

// pro rozbaleni obsahu pod nadpisem, kdyz vedle nej vede samostatny odkaz.
export function DisclosureButton({
  children,
  expanded,
  controls,
  onClick,
}: {
  children: React.ReactNode;
  expanded: boolean;
  controls: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="ui-disclosure-summary"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onClick}
    >
      <DisclosureLabel>{children}</DisclosureLabel>
    </button>
  );
}

function DisclosureLabel({ children }: { children: React.ReactNode }) {
  return (
    <>
      <span className="ui-disclosure-label">{children}</span>
      <span className="ui-disclosure-indicator" aria-hidden="true" />
    </>
  );
}
