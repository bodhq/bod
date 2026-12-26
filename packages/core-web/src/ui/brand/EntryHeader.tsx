import type { ReactNode } from "react";

// pro vstup pred prihlasenim. bez relace nezobrazuj navigaci skolnich agend.
export function EntryHeader({ children }: { children?: ReactNode }) {
  return <header className="ui-entry-header">{children}</header>;
}
