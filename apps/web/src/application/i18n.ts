import { registerTranslations } from "@bod/core";

import { localizedCs, localizedEn } from "./localized-messages";

declare module "@bod/core" {
  interface TranslationCatalogs {
    application: typeof localizedCs;
  }
}
registerTranslations("application", { cs: localizedCs, en: localizedEn });
