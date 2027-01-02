import { mergeMessages, registerTranslations } from "@bod/core";

import * as common from "./common";
import * as connections from "./connections";
import * as fields from "./fields";
import * as library from "./library";

const messagesCatalog = mergeMessages(common, connections, fields, library);

declare module "@bod/core" {
  interface TranslationCatalogs {
    forms: typeof messagesCatalog.cs;
  }
}

registerTranslations("forms", messagesCatalog);
