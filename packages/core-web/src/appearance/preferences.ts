import { create } from "zustand";
import { persist } from "zustand/middleware";

import {
  type AppearancePreferences,
  appearanceDefaults,
  appearanceRules,
  parseAppearance,
} from "./schema";

export { appearanceDefaults };

export function normalizeAppearance(value: unknown): AppearancePreferences {
  return parseAppearance(value, appearanceRules);
}

interface AppearanceState extends AppearancePreferences {
  reset: () => void;
  setAccentColor: (value: string) => void;
  setTextSize: (value: string) => void;
  setDensity: (value: string) => void;
  setReduceMotion: (value: boolean) => void;
  setHighContrast: (value: boolean) => void;
  setContentWidth: (value: string) => void;
  setOverviewClock: (value: string) => void;
  setFontFamily: (value: string) => void;
  setCursor: (value: string) => void;
  setCorners: (value: string) => void;
  setSidebarCollapsed: (value: boolean) => void;
  setTabsIconsOnly: (value: boolean) => void;
  setStripedRows: (value: boolean) => void;
}

export const useAppearanceStore = create<AppearanceState>()(
  persist(
    (set) => {
      const update = (key: keyof AppearancePreferences, value: string | boolean) =>
        set({ [key]: normalizeAppearance({ [key]: value })[key] });
      return {
        ...appearanceDefaults,
        reset: () => set(appearanceDefaults),
        setAccentColor: (value) => update("accentColor", value),
        setTextSize: (value) => update("textSize", value),
        setDensity: (value) => update("density", value),
        setReduceMotion: (value) => update("reduceMotion", value),
        setHighContrast: (value) => update("highContrast", value),
        setContentWidth: (value) => update("contentWidth", value),
        setOverviewClock: (value) => update("overviewClock", value),
        setFontFamily: (value) => update("fontFamily", value),
        setCursor: (value) => update("cursor", value),
        setCorners: (value) => update("corners", value),
        setSidebarCollapsed: (value) => update("sidebarCollapsed", value),
        setTabsIconsOnly: (value) => update("tabsIconsOnly", value),
        setStripedRows: (value) => update("stripedRows", value),
      };
    },
    {
      name: "bod-appearance-storage",
      version: 1,
      partialize: (state) => normalizeAppearance(state),
      migrate: (state) => normalizeAppearance(state),
      merge: (persisted, current) => ({ ...current, ...normalizeAppearance(persisted) }),
    },
  ),
);

export function useOverviewClockMode() {
  return useAppearanceStore((state) => state.overviewClock);
}

export function useSetOverviewClockMode() {
  return useAppearanceStore((state) => state.setOverviewClock);
}
