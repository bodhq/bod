import type { MessageShape } from "@bod/core";
export const summaryCs = {
  "summary.scope":
    "Přehled počítá pouze oprávněné podepsané zápisy, v nichž je žák veden jako účastník. Neověřuje úplnost veškeré naplánované výuky.",
  "summary.missing":
    "V zahrnutých zápisech chybí docházka u {{count}} hodin. Podíl absence proto u dotčených řádků není ověřený.",
  "summary.lessons": "Zahrnuté hodiny",
  "summary.absentTime": "Zameškaný čas",
  "summary.minutes": "{{count}} min",
  "summary.percent": "{{value}} %",
};
export const summaryEn = {
  "summary.scope":
    "This summary covers only authorized signed entries listing the student as a participant. It does not verify that all scheduled teaching has been recorded.",
  "summary.missing":
    "Attendance is missing for {{count}} included lessons. Absence percentages for affected rows are unverified.",
  "summary.lessons": "Included lessons",
  "summary.absentTime": "Time missed",
  "summary.minutes": "{{count}} min",
  "summary.percent": "{{value}}%",
} satisfies MessageShape<typeof summaryCs>;
