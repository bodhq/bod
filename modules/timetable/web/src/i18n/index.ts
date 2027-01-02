import { mergeMessages, registerTranslations } from "@bod/core";

import * as access from "./access";
import * as commands from "./commands";
import * as copy from "./copy";
import * as exports from "./exports";
import * as planningAnalysis from "./planning/analysis";
import * as planningEditor from "./planning/editor";
import * as planningGeneration from "./planning/generation";
import * as planningPreferences from "./planning/preferences";
import * as planningReview from "./planning/review";
import * as planningVersions from "./planning/versions";
import * as preparationAssignmentRequests from "./preparation/assignment-requests";
import * as preparationBlocks from "./preparation/blocks";
import * as preparationCalendar from "./preparation/calendar";
import * as preparationCycles from "./preparation/cycles";
import * as preparationTeachingLoads from "./preparation/teaching-loads";
import * as scheduleCommon from "./schedule/common";
import * as scheduleHistory from "./schedule/history";
import * as substitutionCalendar from "./substitution/calendar";
import * as substitutionCommon from "./substitution/common";
import * as substitutionExtra from "./substitution/extra";
import * as substitutionRequests from "./substitution/requests";
import * as substitutionWork from "./substitution/work";
import * as workspace from "./workspace";

const messagesCatalog = mergeMessages(
  access,
  commands,
  copy,
  exports,
  planningAnalysis,
  planningEditor,
  planningGeneration,
  planningPreferences,
  planningReview,
  planningVersions,
  preparationAssignmentRequests,
  preparationBlocks,
  preparationCalendar,
  preparationCycles,
  preparationTeachingLoads,
  scheduleCommon,
  scheduleHistory,
  substitutionCalendar,
  substitutionCommon,
  substitutionExtra,
  substitutionRequests,
  substitutionWork,
  workspace,
);

declare module "@bod/core" {
  interface TranslationCatalogs {
    timetable: typeof messagesCatalog.cs;
  }
}

registerTranslations("timetable", messagesCatalog);
