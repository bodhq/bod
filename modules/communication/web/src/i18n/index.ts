import { mergeMessages, registerTranslations } from "@bod/core";

import * as audit from "./audit";
import * as common from "./common";
import * as messages from "./messages";
import * as people from "./people";
import * as references from "./references";
import * as teams from "./teams";
import * as workspace from "./workspace";

const messagesCatalog = mergeMessages(
  audit,
  common,
  messages,
  people,
  references,
  teams,
  workspace,
);

declare module "@bod/core" {
  interface TranslationCatalogs {
    communication: typeof messagesCatalog.cs;
  }
}

registerTranslations("communication", messagesCatalog);
