import { type ReactNode, useEffect } from "react";
import { I18nextProvider, useTranslation } from "react-i18next";

import { useAuthUser } from "../auth/store";
import { guestLocale } from "./preferences";
import { i18n } from "./runtime";

function LanguageContext({ children }: { children: ReactNode }) {
  const user = useAuthUser();
  const { i18n: instance } = useTranslation();
  const locale = user?.locale ?? guestLocale();
  useEffect(() => {
    void instance.changeLanguage(locale);
  }, [instance, locale]);
  useEffect(() => {
    document.documentElement.lang = instance.resolvedLanguage ?? "cs";
    document.documentElement.dir = instance.dir();
  }, [instance, instance.resolvedLanguage]);
  return children;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <LanguageContext>{children}</LanguageContext>
    </I18nextProvider>
  );
}
