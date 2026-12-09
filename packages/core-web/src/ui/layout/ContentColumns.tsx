import type { ComponentPropsWithoutRef } from "react";

import { cn } from "../../utils";

export function ContentColumns({
  as: Element = "div",
  className,
  ...props
}: ComponentPropsWithoutRef<"section"> & {
  as?: "div" | "section" | "ul" | "ol";
}) {
  return <Element {...props} className={cn("ui-content-columns", className)} />;
}
