import type { ComponentPropsWithRef } from "react";

import { cn } from "../../utils";

export function NavigationButton({
  className,
  size = "icon",
  tabIndex = 0,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "type"> & {
  "aria-label": string;
  size?: "icon" | "default";
}) {
  return (
    <button
      {...props}
      type="button"
      tabIndex={tabIndex}
      data-size={size}
      className={cn("nav-link ui-navigation-button", className)}
    />
  );
}
