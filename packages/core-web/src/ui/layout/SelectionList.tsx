import type { ComponentPropsWithRef } from "react";

import { cn } from "../../utils";

// pro seznam samostatnych voleb s PaneItem nebo SelectionButton. porovnani sloupcu patri do DataTable.
export function SelectionList({ className, ...props }: ComponentPropsWithRef<"ul">) {
  return <ul {...props} className={cn("ui-plain-list ui-selection-list", className)} />;
}
