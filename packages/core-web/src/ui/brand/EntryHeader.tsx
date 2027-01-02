import type { ReactNode } from "react";

import { Logo } from "./Logo";

// pro vstup pred prihlasenim. bez relace nezobrazuj navigaci skolnich agend.
export function EntryHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="ui-entry-header">
      <Logo />
      {children}
    </header>
  );
}
