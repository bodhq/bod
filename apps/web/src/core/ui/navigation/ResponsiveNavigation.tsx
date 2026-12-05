"use client";

import type { ReactNode } from "react";

import { createContext } from "react";

export const NavigationIconsOnly = createContext(false);

/** Keep module navigation visible and scrollable when the viewport is narrow. */
export function ResponsiveNavigation({ children }: { children: ReactNode }) {
  return (
    <div className="responsive-navigation">
      <div className="responsive-navigation-links">{children}</div>
    </div>
  );
}
