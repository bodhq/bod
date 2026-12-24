import { accentOptions } from "../ui/styles/accents";

export const appearanceDefaults = {
  accentColor: "lime",
  textSize: "md",
  density: "standard",
  reduceMotion: false,
  highContrast: false,
  contentWidth: "wide",
  overviewClock: "analog",
  fontFamily: "brand",
  corners: "soft",
  cursor: "system",
  sidebarCollapsed: false,
  tabsIconsOnly: false,
  stripedRows: false,
};
export type AppearancePreferences = typeof appearanceDefaults;
const choices: Partial<Record<keyof AppearancePreferences, readonly string[]>> = {
  accentColor: accentOptions,
  textSize: ["sm", "md", "lg"],
  density: ["compact", "standard", "relaxed"],
  contentWidth: ["focused", "wide"],
  overviewClock: ["digital", "analog", "hidden"],
  fontFamily: ["brand", "system"],
  corners: ["subtle", "soft", "round"],
  cursor: ["system", "bod"],
};
export const appearanceRules = { defaults: appearanceDefaults, choices };

// stejnou funkci vkladame i do hlavicky HTML, vsechny vstupy proto predavame primo
export function parseAppearance(
  value: unknown,
  { defaults, choices }: typeof appearanceRules,
): AppearancePreferences {
  const result = { ...defaults };
  if (!value || typeof value !== "object") return result;
  for (const key of Object.keys(defaults) as (keyof AppearancePreferences)[]) {
    const item = (value as Record<string, unknown>)[key];
    const options = choices[key];
    if (options && typeof item === "string" && options.includes(item))
      Object.assign(result, { [key]: item });
    else if (!options && typeof item === "boolean") Object.assign(result, { [key]: item });
  }
  return result;
}
