import type { ComponentPropsWithRef } from "react";

import { cn } from "../../utils";

export function NavigationButton({
  className,
  size = "icon",
  disclosure,
  tabIndex = 0,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "type"> & {
  "aria-label": string;
  size?: "icon" | "default" | "inline";
  disclosure?: boolean;
}) {
  return (
    <button
      {...props}
      type="button"
      tabIndex={tabIndex}
      data-size={size}
      data-disclosure={disclosure || undefined}
      className={cn(size === "inline" ? "ui-link" : "nav-link ui-navigation-button", className)}
    />
  );
}
