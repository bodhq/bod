import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Select } from "../../ui/forms/Select";
import { isLocale, type Locale, languages, locales, resolveLocale } from "../languages";
import { setGuestLocale } from "../preferences";

// pro zmenu jazyka rozhrani, jazyk skolnich dat res v agende.
export function LanguageChoice({
  value,
  label,
  "aria-label": accessibleName,
  onChange = setGuestLocale,
  disabled = false,
  compact = false,
}: {
  value?: Locale;
  label?: string;
  "aria-label"?: string;
  onChange?: (locale: Locale) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const current = value ?? resolveLocale(i18n.language);
  return (
    <Select
      variant={compact ? "navigation" : "field"}
      icon={Languages}
      label={label}
      aria-label={accessibleName ?? label ?? t("language.label")}
      value={current}
      onValueChange={(next) => {
        if (isLocale(next) && next !== current) onChange(next);
      }}
      disabled={disabled}
    >
      {locales.map((locale) => (
        <option key={locale} value={locale} lang={locale}>
          {languages[locale].name}
        </option>
      ))}
    </Select>
  );
}
