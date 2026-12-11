import type { MessageShape } from "@bod/core";
export const historyCs = {
  "history.lessons": "Historie výuky",
  "history.hint":
    "Původní hodiny, které byly nahrazeny při zveřejnění nové verze rozvrhu. Aktuální výuku najdete v běžném přehledu.",
  "history.empty": "V tomto období nejsou žádné nahrazené hodiny.",
  "history.replacedAt": "Nahrazeno",
};
export const historyEn = {
  "history.lessons": "Teaching history",
  "history.hint":
    "Original lessons retired when a replacement timetable was published. Current lessons appear in the regular timetable.",
  "history.empty": "No retired lessons in this period.",
  "history.replacedAt": "Replaced",
} satisfies MessageShape<typeof historyCs>;
