import type { MessageShape } from "@bod/core";

export const cs = {
  "qualifications.title": "Odbornost učitelů",
  "qualifications.hint":
    "Evidujte ověřenou odbornost k předmětu a její platnost. Přidělení učitele ke třídě se upravuje v úvazcích.",
  "qualifications.teacher": "Učitel",
  "qualifications.subject": "Předmět",
  "qualifications.chooseTeacher": "Vyberte učitele…",
  "qualifications.chooseSubject": "Vyberte předmět…",
  "qualifications.choosePair": "Vyberte učitele a předmět",
  "qualifications.loading": "Načítám evidenci odbornosti…",
  "qualifications.status": "Ověřený stav",
  "qualifications.qualified": "Splňuje odbornost",
  "qualifications.notQualified": "Nesplňuje odbornost",
  "qualifications.unknown": "Neevidováno",
  "qualifications.from": "Platí od",
  "qualifications.to": "Platí do včetně",
  "qualifications.period": "Platnost údaje",
  "qualifications.openEnd": "Prázdné datum znamená bez omezení konce platnosti.",
  "qualifications.source": "Zdroj ověření",
  "qualifications.sourceHint": "Uveďte podklad, podle kterého škola stav ověřila.",
  "qualifications.closePrevious": "Ukončit předchozí platnost při začátku nového údaje",
  "qualifications.save": "Uložit odbornost",
  "qualifications.add": "Přidat platnost",
  "qualifications.edit": "Upravit",
  "qualifications.remove": "Odstranit údaj",
  "qualifications.removeHint":
    "Odstraní se pouze vybraná platnost. Chybějící údaj znamená neověřenou odbornost, nikoli její nesplnění. Změna se znovu zkontroluje vůči výuce.",
  "qualifications.until": "až",
  "qualifications.withoutEnd": "bez konce platnosti",
  "qualifications.empty": "Odbornost pro tuto dvojici není evidovaná",
  "qualifications.emptyHint": "Chybějící údaj neznamená, že učitel odbornost nesplňuje.",
  "qualifications.invalid": "Zkontrolujte platnost a zdroj ověření.",
  "qualifications.changed":
    "Evidence se mezitím změnila. Načtěte aktuální údaje a zkontrolujte je.",
  "qualifications.overlap":
    "Platnosti se překrývají. Upravte období nebo potvrďte ukončení předchozí platnosti.",
  "qualifications.stale":
    "Evidence se mezitím změnila. Rozepsané hodnoty zůstaly zachované; před dalším uložením znovu otevřete aktuální údaj.",
  "qualifications.sessionChanged": "Přihlášení se změnilo. Otevřete evidenci znovu.",
} as const;

export const en = {
  "qualifications.title": "Teacher qualifications",
  "qualifications.hint":
    "Record verified subject qualifications and their validity. Assign teachers to classes in teaching assignments.",
  "qualifications.teacher": "Teacher",
  "qualifications.subject": "Subject",
  "qualifications.chooseTeacher": "Choose a teacher…",
  "qualifications.chooseSubject": "Choose a subject…",
  "qualifications.choosePair": "Choose a teacher and subject",
  "qualifications.loading": "Loading qualification records…",
  "qualifications.status": "Verified status",
  "qualifications.qualified": "Qualified",
  "qualifications.notQualified": "Not qualified",
  "qualifications.unknown": "Not recorded",
  "qualifications.from": "Valid from",
  "qualifications.to": "Valid through",
  "qualifications.period": "Validity period",
  "qualifications.openEnd": "Leave empty for no end date.",
  "qualifications.source": "Verification source",
  "qualifications.sourceHint": "Identify the evidence used by the school to verify this status.",
  "qualifications.closePrevious": "End the previous validity when the new record starts",
  "qualifications.save": "Save qualification",
  "qualifications.add": "Add validity period",
  "qualifications.edit": "Edit",
  "qualifications.remove": "Remove record",
  "qualifications.removeHint":
    "Only the selected period is removed. Missing evidence means unverified, not unqualified. The change is checked against teaching again.",
  "qualifications.until": "to",
  "qualifications.withoutEnd": "with no end date",
  "qualifications.empty": "No qualification recorded for this pair",
  "qualifications.emptyHint": "Missing evidence does not mean the teacher is unqualified.",
  "qualifications.invalid": "Check the validity period and verification source.",
  "qualifications.changed": "The records have changed. Reload and review the current information.",
  "qualifications.overlap":
    "Validity periods overlap. Adjust the dates or confirm ending the previous period.",
  "qualifications.stale":
    "The records have changed. Your draft is preserved; reopen the current record before saving again.",
  "qualifications.sessionChanged": "Your session has changed. Open these records again.",
} satisfies MessageShape<typeof cs>;
