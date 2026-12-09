import { type MessageShape, registerTranslations } from "@bod/core";

import { exportsCs, exportsEn } from "../exports/messages";
import { analysisCs, analysisEn } from "../planning/analysis/messages";
import { editorCs, editorEn } from "../planning/editor/messages";
import { generationCs, generationEn } from "../planning/generation/messages";
import { preferenceCs, preferenceEn } from "../planning/preferences/messages";
import { versionCs, versionEn } from "../planning/versions/messages";
import { cycleCs, cycleEn } from "../preparation/cycles/messages";
import { teachingLoadsCs, teachingLoadsEn } from "../preparation/teaching-loads/messages";
import { substitutionCs, substitutionEn } from "../substitution/messages";
import { requestCs, requestEn } from "../substitution/requests/messages";
import { workspaceCs, workspaceEn } from "../workspace/messages";
import { commonCs, commonEn } from "./common";

const cs = {
  ...analysisCs,
  ...generationCs,
  ...editorCs,
  ...requestCs,
  ...commonCs,
  ...workspaceCs,
  ...teachingLoadsCs,
  ...substitutionCs,
  ...preferenceCs,
  ...exportsCs,
  ...versionCs,
  ...cycleCs,
} as const;
const en = {
  ...analysisEn,
  ...generationEn,
  ...editorEn,
  ...requestEn,
  ...commonEn,
  ...workspaceEn,
  ...teachingLoadsEn,
  ...substitutionEn,
  ...preferenceEn,
  ...exportsEn,
  ...versionEn,
  ...cycleEn,
} satisfies MessageShape<typeof cs>;
declare module "@bod/core" {
  interface TranslationCatalogs {
    timetable: typeof cs;
  }
}
registerTranslations("timetable", { cs, en });
