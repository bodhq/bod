import { mergeMessages, registerTranslations } from "@bod/core";

import * as attendanceCommon from "./attendance/common";
import * as attendanceDeadlines from "./attendance/deadlines";
import * as attendanceReview from "./attendance/review";
import * as attendanceSummary from "./attendance/summary";
import * as common from "./common";
import * as completeness from "./completeness";
import * as copy from "./copy";
import * as excusesCommands from "./excuses/commands";
import * as excusesCommon from "./excuses/common";
import * as journal from "./journal";
import * as notices from "./notices";
import * as policies from "./policies";
import * as workspace from "./workspace";

const messagesCatalog = mergeMessages(
  attendanceCommon,
  attendanceDeadlines,
  attendanceReview,
  attendanceSummary,
  common,
  completeness,
  copy,
  excusesCommands,
  excusesCommon,
  journal,
  notices,
  policies,
  workspace,
);

declare module "@bod/core" {
  interface TranslationCatalogs {
    classbook: typeof messagesCatalog.cs;
  }
}

registerTranslations("classbook", messagesCatalog);
