import type { MessageShape } from "@bod/core";

export const cs = {
  "inspection.candidates": "Prověřit výběr žáků",
  "inspection.candidatesHint":
    "Žáci v rozsahu skupiny podle platného zařazení a aktivního účtu k uvedenému dni. Sloupec členství ukazuje zařazení právě do této skupiny.",
  "inspection.day": "Stav ke dni",
  "inspection.search": "Najít žáka",
  "inspection.filter": "Rozsah seznamu",
  "inspection.all": "Všichni v rozsahu",
  "inspection.notMembers": "Dosud nezařazení",
  "inspection.student": "Žák",
  "inspection.class": "Třída",
  "inspection.member": "Členství ve skupině",
  "inspection.yes": "Zařazen",
  "inspection.no": "Nezařazen",
  "inspection.empty": "Pro tento den a hledání nejsou dostupní žáci",
  "inspection.completeness": "Kontrola dělení",
  "inspection.hint":
    "Kontrola celého období platnosti dělení v jeho školním roce. Souhrn počítá různé žáky, nikoli součet jejich opakovaných výskytů.",
  "inspection.complete": "Dělení je úplné",
  "inspection.incomplete": "Dělení vyžaduje opravu",
  "inspection.missing": "Nezařazení v žádné skupině",
  "inspection.duplicate": "Zařazení do více skupin",
  "inspection.extra": "Žáci mimo třídu dělení",
  "inspection.interval": "{{from}} až {{to}}",
  "inspection.groupsMissing": "Dělení potřebuje alespoň dvě výsledné skupiny.",
  "inspection.unresolved": "Další jména nejsou dostupná: {{count}}",
  "inspection.divisionUnavailable": "Podklady dělení nejsou dostupné",
} as const;

export const en = {
  "inspection.candidates": "Review student selection",
  "inspection.candidatesHint":
    "Students within the group scope, based on valid enrollment and an active account on the selected date. The membership column refers to this specific group.",
  "inspection.day": "As of date",
  "inspection.search": "Find a student",
  "inspection.filter": "List scope",
  "inspection.all": "Everyone in scope",
  "inspection.notMembers": "Not yet enrolled",
  "inspection.student": "Student",
  "inspection.class": "Class",
  "inspection.member": "Group membership",
  "inspection.yes": "Enrolled",
  "inspection.no": "Not enrolled",
  "inspection.empty": "No students available for this date and search",
  "inspection.completeness": "Division check",
  "inspection.hint":
    "Checks the division's entire validity period within its school year. The summary counts distinct students, not the sum of repeated occurrences.",
  "inspection.complete": "The division is complete",
  "inspection.incomplete": "The division needs corrections",
  "inspection.missing": "Missing from every group",
  "inspection.duplicate": "Enrolled in multiple groups",
  "inspection.extra": "Outside the division's class",
  "inspection.interval": "{{from}} to {{to}}",
  "inspection.groupsMissing": "A division requires at least two resulting groups.",
  "inspection.unresolved": "Additional names unavailable: {{count}}",
  "inspection.divisionUnavailable": "Division information unavailable",
} satisfies MessageShape<typeof cs>;
