import { i18n, type Locale } from "./runtime";

const guestPreference = "bod-login-language";

export function guestLocale(): Locale {
  try {
    return localStorage.getItem(guestPreference) === "en" ? "en" : "cs";
  } catch {
    return "cs";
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
