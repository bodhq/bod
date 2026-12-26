import { mergeMessages, registerTranslations } from "@bod/core";

import * as administration from "./administration";
import * as classesAllocation from "./classes/allocation";
import * as classesCommon from "./classes/common";
import * as classesEnrollment from "./classes/enrollment";
import * as classesImpacts from "./classes/impacts";
import * as copy from "./copy";
import * as familiesAccess from "./families/access";
import * as familiesCommon from "./families/common";
import * as groupsCommon from "./groups/common";
import * as groupsInspection from "./groups/inspection";
import * as identity from "./identity";
import * as people from "./people";
import * as profiles from "./profiles";
import * as qualifications from "./qualifications";
import * as registry from "./registry";
import * as reportIssues from "./report-issues";
import * as reportReview from "./report-review";
import * as studentImport from "./student-import";
import * as students from "./students";
import * as studyTransfer from "./study-transfer";
import * as workspace from "./workspace";
import * as yearsRollover from "./years/rollover";

const messagesCatalog = mergeMessages(
  administration,
  classesAllocation,
  classesCommon,
  classesEnrollment,
  classesImpacts,
  copy,
  familiesAccess,
  familiesCommon,
  groupsCommon,
  groupsInspection,
  qualifications,
  identity,
  people,
  profiles,
  registry,
  reportIssues,
  reportReview,
  studentImport,
  students,
  studyTransfer,
  workspace,
  yearsRollover,
);

declare module "@bod/core" {
  interface TranslationCatalogs {
    school: typeof messagesCatalog.cs;
  }
}

registerTranslations("school", messagesCatalog);
