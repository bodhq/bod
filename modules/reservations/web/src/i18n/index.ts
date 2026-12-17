import { mergeMessages, registerTranslations } from "@bod/core";

import * as booking from "./booking";
import * as common from "./common";

const messagesCatalog = mergeMessages(booking, common);

declare module "@bod/core" {
  interface TranslationCatalogs {
    reservations: typeof messagesCatalog.cs;
  }
}

registerTranslations("reservations", messagesCatalog);
