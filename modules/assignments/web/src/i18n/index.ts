import { mergeMessages, registerTranslations } from "@bod/core";

import * as activitiesAuthoring from "./activities/authoring";
import * as activitiesCommon from "./activities/common";
import * as activitiesLive from "./activities/live";
import * as common from "./common";
import * as connections from "./connections";
import * as submissions from "./submissions";
import * as workflowBoard from "./workflow/board";
import * as workflowCommon from "./workflow/common";

const messagesCatalog = mergeMessages(
  activitiesAuthoring,
  activitiesCommon,
  activitiesLive,
  common,
  connections,
  submissions,
  workflowBoard,
  workflowCommon,
);

declare module "@bod/core" {
  interface TranslationCatalogs {
    assignments: typeof messagesCatalog.cs;
  }
}

registerTranslations("assignments", messagesCatalog);
