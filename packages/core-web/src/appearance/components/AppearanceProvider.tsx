import { useLayoutEffect } from "react";

import { NavigationIconsOnly } from "../../ui/navigation/ResponsiveNavigation";
import { applyAppearance } from "../attributes";
import { useAppearanceStore } from "../preferences";

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  const appearance = useAppearanceStore();
  useLayoutEffect(() => applyAppearance(appearance), [appearance]);
  return (
    <NavigationIconsOnly.Provider value={appearance.tabsIconsOnly}>
      {children}
    </NavigationIconsOnly.Provider>
  );
}
