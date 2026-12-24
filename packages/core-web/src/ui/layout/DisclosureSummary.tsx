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
      <span className="ui-disclosure-label">{children}</span>
      <span className="ui-disclosure-indicator" aria-hidden="true" />
    </summary>
  );
}
