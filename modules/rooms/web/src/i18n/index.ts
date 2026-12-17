import { mergeMessages, registerTranslations } from "@bod/core";

import * as availability from "./availability";
import * as copy from "./copy";
import * as equipment from "./equipment";
import * as floorPlans from "./floor-plans";
import * as inventory from "./inventory";
import * as transfersCommon from "./transfers/common";
import * as transfersVerified from "./transfers/verified";
import * as workspace from "./workspace";

const messagesCatalog = mergeMessages(
  availability,
  copy,
  equipment,
  floorPlans,
  inventory,
  transfersCommon,
  transfersVerified,
  workspace,
);

declare module "@bod/core" {
  interface TranslationCatalogs {
    rooms: typeof messagesCatalog.cs;
  }
}

registerTranslations("rooms", messagesCatalog);
