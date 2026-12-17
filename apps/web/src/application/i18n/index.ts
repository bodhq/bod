import { registerTranslations } from "@bod/core";

import * as application from "./common";
import * as overview from "./overview";

declare module "@bod/core" {
  interface TranslationCatalogs {
    application: typeof application.cs;
    overview: typeof overview.cs;
  }
}

registerTranslations("application", application);
registerTranslations("overview", overview);
