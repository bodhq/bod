import { mergeMessages, registerTranslations } from "@bod/core";

import * as common from "./common";
import * as events from "./events";

const messagesCatalog = mergeMessages(common, events);

declare module "@bod/core" {
  interface TranslationCatalogs {
    calendar: typeof messagesCatalog.cs;
  }
}

registerTranslations("calendar", messagesCatalog);
