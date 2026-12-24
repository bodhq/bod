import type { appearanceDefaults } from "./preferences";

// stejne atributy pred spustenim aplikace i po zmene nastaveni v uctu
export function applyAppearance(appearance: Partial<typeof appearanceDefaults>) {
  const root = document.documentElement;
  const attributes = {
    "data-accent": appearance.accentColor,
    "data-sidebar-collapsed": appearance.sidebarCollapsed === true,
    "data-text-size": appearance.textSize,
    "data-density": appearance.density,
    "data-content-width": appearance.contentWidth,
    "data-font": appearance.fontFamily,
    "data-cursor": appearance.cursor,
    "data-corners": appearance.corners,
    "data-row-guides": appearance.stripedRows === true ? "striped" : "plain",
    "data-reduce-motion": appearance.reduceMotion === true,
    "data-high-contrast": appearance.highContrast === true,
  };
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value !== "string" && typeof value !== "boolean") continue;
    if (root.getAttribute(name) !== String(value)) root.setAttribute(name, String(value));
  }
}
