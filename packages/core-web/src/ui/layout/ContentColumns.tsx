import { Children, type ComponentPropsWithoutRef } from "react";

import { cn } from "../../utils";

// pro souvisejici obsah vedle sebe, pro vyber s detailem pouzij MasterDetail.
export function ContentColumns({
  as: Element = "div",
  className,
  children,
  layout = "flow",
  ...props
}: ComponentPropsWithoutRef<"section"> & {
  as?: "div" | "section" | "ul" | "ol";
  layout?: "flow" | "paired";
}) {
  return (
    <Element {...props} data-layout={layout} className={cn("ui-content-columns", className)}>
      {layout === "flow" && Element !== "ul" && Element !== "ol"
        ? Children.map(children, (child) =>
            child == null ? null : <div className="ui-content-column-item">{child}</div>,
          )
        : children}
    </Element>
  );
}
