import type { Locale } from "./runtime";

import { useTranslation } from "react-i18next";

import { ChoiceGroup } from "../ui/forms/ChoiceGroup";
import { setGuestLocale } from "./preferences";

/** nazvy jazyku zustavaji rozpoznatelne v obou jazycich rozhrani */
export function LanguageChoice({
  onChange = setGuestLocale,
  disabled = false,
}: {
  onChange?: (locale: Locale) => void;
  disabled?: boolean;
}) {
  const { t, i18n } = useTranslation();
  return (
    <ChoiceGroup
      label={t("language.label")}
      value={i18n.resolvedLanguage === "en" ? "en" : "cs"}
      onChange={onChange}
      disabled={disabled}
      options={[
        { value: "cs", label: "Čeština", lang: "cs" },
        { value: "en", label: "English", lang: "en" },
      ]}
    />
  );
}
