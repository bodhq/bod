import { type MessageShape, mergeMessages, registerTranslations } from "@bod/core";

import * as application from "./common";
import * as libraryLabels from "./library";
import * as overview from "./overview";
import plansCs from "./plans-cs.json";
import plansEn from "./plans-en.json";

const library = mergeMessages(libraryLabels, {
  cs: plansCs,
  en: plansEn satisfies MessageShape<typeof plansCs>,
});

declare module "@bod/core" {
  interface TranslationCatalogs {
    application: typeof application.cs;
    library: typeof library.cs;
    overview: typeof overview.cs;
  }
}

registerTranslations("application", application);
registerTranslations("library", library);
registerTranslations("overview", overview);
