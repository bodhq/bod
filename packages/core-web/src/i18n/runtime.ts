import type { TranslationCatalogs } from "..";
import type { Catalog } from "./catalog";

import { createInstance } from "i18next";
import { initReactI18next } from "react-i18next";

import { coreMessages } from "./index";
import { defaultLocale, locales } from "./languages";

export { formatLocale, getLanguage, type Locale, locales, standaloneLabel } from "./languages";
export const i18n = createInstance();
void i18n.use(initReactI18next).init({
  lng: defaultLocale,
  fallbackLng: defaultLocale,
  supportedLngs: locales,
  defaultNS: "core",
  ns: ["core"],
  keySeparator: false,
  resources: Object.fromEntries(
    locales.map((locale) => [locale, { core: coreMessages[locale] ?? {} }]),
  ),
  initAsync: false,
  returnEmptyString: false,
  interpolation: { escapeValue: false },
  // modul registruje slovniky pred vykreslenim, shell potrebuje jen zmenu jazyka
  react: { useSuspense: false },
});

export function registerTranslations<N extends keyof TranslationCatalogs>(
  namespace: N,
  messages: Catalog<TranslationCatalogs[N]>,
) {
  for (const locale of locales) {
    const dictionary = messages[locale];
    if (dictionary) i18n.addResourceBundle(locale, namespace, dictionary);
  }
}

type LabelKey<T> = {
  [K in keyof T]: T[K] extends `${string}{{${string}` ? never : K;
}[keyof T] &
  string;

export type MessageReference = {
  [N in keyof TranslationCatalogs]: { namespace: N; key: LabelKey<TranslationCatalogs[N]> };
}[keyof TranslationCatalogs];

type QualifiedLabel = {
  [N in keyof TranslationCatalogs]: `${N}:${LabelKey<TranslationCatalogs[N]>}`;
}[keyof TranslationCatalogs];

export function messageLabel(reference: MessageReference) {
  const key = [reference.namespace, reference.key].join(":") as QualifiedLabel;
  return String(i18n.t(key));
}

export function messageError(reference: MessageReference): Error {
  const error = new Error(messageLabel(reference));
  Object.defineProperty(error, "message", { get: () => messageLabel(reference) });
  return error;
}

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "core";
    keySeparator: false;
    resources: TranslationCatalogs;
    returnNull: false;
    strictKeyChecks: true;
  }
}

export { useTranslation } from "react-i18next";
