import { defaultLocale, resolveLocale } from "./languages";
import { i18n, type Locale } from "./runtime";

const guestPreference = "bod-login-language";

export function guestLocale(): Locale {
  try {
    return resolveLocale(localStorage.getItem(guestPreference));
  } catch {
    return defaultLocale;
  }
}

export function setGuestLocale(locale: Locale) {
  try {
    localStorage.setItem(guestPreference, locale);
  } catch {
    // volba jazyka funguje i bez pristupu k ulozisti prohlizece
  }
  void i18n.changeLanguage(locale);
}
