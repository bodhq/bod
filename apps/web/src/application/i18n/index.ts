import { registerTranslations } from "@bod/core";

import * as application from "./common";
import * as library from "./library";
import * as overview from "./overview";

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
