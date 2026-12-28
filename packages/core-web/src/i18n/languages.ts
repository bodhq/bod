import { cs } from "@daypicker/react/locale/cs";
import { enGB } from "@daypicker/react/locale/en-GB";

// vlastni nazev zustava citelny i po nechtenem prepnuti jazyka
export const languages = {
  cs: { name: "Čeština", format: "cs-CZ", calendar: cs },
  en: { name: "English", format: "en-GB", calendar: enGB },
} as const;

export type Locale = keyof typeof languages;
export const locales = Object.keys(languages) as Locale[];
export const defaultLocale: Locale = "cs";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && Object.hasOwn(languages, value);
}

export function resolveLocale(value?: string | null): Locale {
  if (isLocale(value)) return value;
  const language = value?.split("-")[0]?.toLowerCase();
  return isLocale(language) ? language : defaultLocale;
}

export function getLanguage(language?: string) {
  return languages[resolveLocale(language)];
}

// jen pro samostatne lokalizovane popisky. vlastni jmena a obsah uzivatelu nemenime.
export function standaloneLabel(value: string, language?: string) {
  return value.replace(/^\p{Ll}/u, (initial) => initial.toLocaleUpperCase(formatLocale(language)));
}

export function formatLocale(language?: string) {
  return getLanguage(language).format;
}
