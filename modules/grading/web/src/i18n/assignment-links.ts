import type { MessageShape } from "@bod/core";

export const cs = {
  "attemptLinks.assignment": "Hodnocený úkol",
  "attemptLinks.openAttempt": "Otevřít pokus č. {{number}}",
  "attemptLinks.attempt": "Pokus č. {{number}}",
  "attemptLinks.missingCourse":
    "Pro dnešní datum se ve vaší výuce nenašla skupina s předmětem tohoto úkolu.",
  "attemptLinks.missingStudent": "Žák není pro dnešní datum v seznamu této výukové skupiny.",
  "attemptLinks.existing": "Připojit existující",
  "attemptLinks.saveLink": "Uložit a připojit koncept",
  "attemptLinks.pending": "Připojuji uložený koncept k pokusu…",
  "attemptLinks.partial": "Koncept je uložený v klasifikační knize. Zkuste znovu jen připojení.",
  "attemptLinks.saved": "Koncept je připojen k pokusu.",
  "attemptLinks.openGradebook": "Otevřít klasifikační knihu",
  "attemptLinks.sourceTitle": "Hodnocení odevzdaného úkolu",
  "attemptLinks.sourceHint":
    "Otevřete koncept známky a připojte ho k tomuto pokusu ještě před zveřejněním.",
  "attemptLinks.backToAttempt": "Zpět k pokusu úkolu",
  "attemptLinks.unavailable": "Připojená známka není v tomto pohledu dostupná",
  "attemptLinks.title": "Hodnocení pokusu",
  "attemptLinks.add": "Připojit známku",
  "attemptLinks.hint": "Známka se váže na tento konkrétní pokus. Propojení samo nic nezveřejňuje.",
  "attemptLinks.empty": "Tento pokus zatím nemá připojenou známku",
  "attemptLinks.remove": "Odpojit známku",
  "attemptLinks.removeHint": "Odebere se pouze vazba na pokus. Koncept známky zůstane zachovaný.",
  "attemptLinks.selectHint":
    "Vyberte existující koncept známky stejného žáka, předmětu a skupiny. Zveřejněné známky nelze připojovat ani odpojovat.",
  "attemptLinks.select": "Koncept známky",
  "attemptLinks.choose": "Vyberte známku",
  "attemptLinks.noSelection": "Nejprve vyberte koncept známky.",
  "attemptLinks.noDrafts":
    "Pro tohoto žáka a výuku není dostupný koncept. Vytvořte jej v klasifikační knize.",
  "attemptLinks.alreadyHere": "Tato známka už je připojená k tomuto pokusu.",
  "attemptLinks.alreadyElsewhere":
    "Tato známka je připojená k jinému pokusu. Nejprve ji odpojte u původního pokusu.",
  "attemptLinks.choice": "Známka {{value}}, {{date}}",
} as const;

export const en = {
  "attemptLinks.assignment": "Graded assignment",
  "attemptLinks.openAttempt": "Open attempt {{number}}",
  "attemptLinks.attempt": "Attempt {{number}}",
  "attemptLinks.missingCourse":
    "Your teaching list for today does not include this assignment’s group and subject.",
  "attemptLinks.missingStudent": "The student is not listed in this teaching group for today.",
  "attemptLinks.existing": "Link existing grade",
  "attemptLinks.saveLink": "Save and link draft",
  "attemptLinks.pending": "Linking the saved draft to the attempt…",
  "attemptLinks.partial": "The gradebook already contains this draft. Retry linking it.",
  "attemptLinks.saved": "Draft linked to this attempt.",
  "attemptLinks.openGradebook": "Open gradebook",
  "attemptLinks.sourceTitle": "Grading submitted work",
  "attemptLinks.sourceHint": "Open a draft grade and link it to this attempt before publishing.",
  "attemptLinks.backToAttempt": "Back to assignment attempt",
  "attemptLinks.unavailable": "The linked grade is not available in this view",
  "attemptLinks.title": "Attempt grades",
  "attemptLinks.add": "Link a grade",
  "attemptLinks.hint":
    "Grades are linked to this specific attempt. Linking does not publish a grade.",
  "attemptLinks.empty": "No grade is linked to this attempt yet",
  "attemptLinks.remove": "Unlink grade",
  "attemptLinks.removeHint": "Only the attempt link will be removed. The draft grade will remain.",
  "attemptLinks.selectHint":
    "Choose an existing draft for the same student, subject and group. Published grades cannot be linked or unlinked.",
  "attemptLinks.select": "Draft grade",
  "attemptLinks.choose": "Choose a grade",
  "attemptLinks.noSelection": "Choose a draft grade first.",
  "attemptLinks.noDrafts":
    "No draft is available for this student and course. Create one in the gradebook.",
  "attemptLinks.alreadyHere": "This grade is already linked to this attempt.",
  "attemptLinks.alreadyElsewhere":
    "This grade is linked to another attempt. Unlink it from that attempt first.",
  "attemptLinks.choice": "Grade {{value}}, {{date}}",
} satisfies MessageShape<typeof cs>;
