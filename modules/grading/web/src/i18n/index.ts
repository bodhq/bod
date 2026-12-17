import { mergeMessages, registerTranslations } from "@bod/core";

import * as academic from "./academic";
import * as assessments from "./assessments";
import * as assignmentLinks from "./assignment-links";
import * as classification from "./classification";
import * as common from "./common";
import * as policies from "./policies";
import * as retakes from "./retakes";

const messagesCatalog = mergeMessages(
  academic,
  assessments,
  assignmentLinks,
  classification,
  common,
  policies,
  retakes,
);

declare module "@bod/core" {
  interface TranslationCatalogs {
    grading: typeof messagesCatalog.cs;
  }
}

registerTranslations("grading", messagesCatalog);
