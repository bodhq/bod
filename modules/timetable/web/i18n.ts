import { type MessageShape, registerTranslations } from "@bod/core";

const cs = {
  "setup.recordsError": "Podklady pro přípravu výuky se nepodařilo načíst.",
  "setup.needGroups": "Nejprve připravte skupinu žáků",
  "setup.groupsHint":
    "Pro běžnou výuku stačí skupina celé třídy. Potom jí přiřadíte předmět a vyučujícího.",
  "setup.openGroups": "Připravit výukové skupiny",

  "navigation.title": "Rozvrh",
  "schedule.label": "Týdenní rozvrh",
  "detail.code": "Zkratka",
  "detail.when": "Termín výuky",
  "detail.group": "Třída / skupina",
  "detail.teacher": "Vyučující",
  "detail.room": "Učebna",
  "detail.noRoom": "Neurčena",
  "detail.cancelled": "Zrušená výuka",
  "detail.modified": "Změna výuky",
} as const;
const en = {
  "setup.recordsError": "Teaching preparation records could not be loaded.",
  "setup.needGroups": "Prepare a student group first",
  "setup.groupsHint":
    "For regular teaching, use a whole-class group. Then assign its subject and teacher.",
  "setup.openGroups": "Prepare teaching groups",

  "navigation.title": "Timetable",
  "schedule.label": "Weekly timetable",
  "detail.code": "Code",
  "detail.when": "Lesson time",
  "detail.group": "Class / group",
  "detail.teacher": "Teacher",
  "detail.room": "Room",
  "detail.noRoom": "Not assigned",
  "detail.cancelled": "Cancelled lesson",
  "detail.modified": "Lesson changed",
} satisfies MessageShape<typeof cs>;
declare module "@bod/core" {
  interface TranslationCatalogs {
    timetable: typeof cs;
  }
}
registerTranslations("timetable", { cs, en });
