import { type Locale, locales } from "./languages";

export type MessageShape<T> = { [K in keyof T]: string };

type Dictionary = Record<string, string>;

export type Catalog<T> = {
  cs: T;
  en: MessageShape<T>;
} & Partial<Record<Locale, Partial<MessageShape<T>>>>;

type Part = Catalog<Dictionary>;

type Combined<T extends readonly Part[]> = T extends readonly [
  infer First extends Part,
  ...infer Rest extends Part[],
]
  ? First["cs"] & Combined<Rest>
  : unknown;

// doslovne typy ceskych textu umoznuji kontrolovat parametry prekladu
export function mergeMessages<const T extends readonly Part[]>(...parts: T) {
  const messages = Object.fromEntries(locales.map((locale) => [locale, {}])) as Record<
    Locale,
    Dictionary
  >;
  for (const part of parts) {
    if (import.meta.env?.DEV) {
      for (const key of Object.keys(part.cs)) {
        if (Object.hasOwn(messages.cs, key)) throw new Error(`Duplicate translation key: ${key}`);
      }
    }
    for (const locale of locales) Object.assign(messages[locale], part[locale]);
  }
  return messages as Catalog<Combined<T>>;
}
