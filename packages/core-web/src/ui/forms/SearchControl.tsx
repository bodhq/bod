import type { ComponentPropsWithRef, ReactElement } from "react";

import { Search } from "lucide-react";

import { cn } from "../../utils";

// pro hledani s vlastnim vstupem knihovny, v beznem formulari pouzij Input type="search"
// vnitrni pole zachovava ui-control, popisek a klavesove ovladani
export function SearchControl({ children }: { children: ReactElement }) {
  return (
    <div className="ui-search-control">
      <Search size={18} aria-hidden="true" />
      {children}
    </div>
  );
}

// pro otevreni vyhledavaciho dialogu. dotaz uzivatel pise az v dialogu.
export function SearchTrigger({
  className,
  children,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "type">) {
  return (
    <button
      {...props}
      type="button"
      aria-haspopup="dialog"
      className={cn("ui-control ui-search-trigger", className)}
    >
      <Search size={18} aria-hidden="true" />
      {children}
    </button>
  );
}
