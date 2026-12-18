import type { MessageShape } from "@bod/core";

export const cs = {
  "agendaImpact.enrollment": "Zařazení",
  "agendaImpact.timetable": "Výuka",
  "agendaImpact.assignments": "Úkoly",
  "agendaImpact.forms": "Formuláře",
  "agendaImpact.calendar": "Kalendář",
  "agendaImpact.show": "Zkontrolovat návaznosti",
  "agendaImpact.refresh":
    "Obnovte hlavní náhled zařazení. Tyto návaznosti již nelze použít jako aktuální kontrolu.",
  "agendaImpact.ownScope":
    "Přehled obsahuje pouze vaše záznamy. Záznamy ostatních autorů zde nejsou prověřené.",
  "agendaImpact.allScope": "Přehled zahrnuje záznamy všech autorů v rozsahu této kontroly.",
  "agendaImpact.empty": "V tomto rozsahu nebyly nalezeny související záznamy",
  "agendaImpact.unknownStudent": "Jméno žáka není dostupné",
  "agendaImpact.joining": "Přechází do cílové skupiny",
  "agendaImpact.leaving": "Opouští původní skupinu",
  "agendaImpact.recipient": "Je mezi uloženými příjemci",
  "agendaImpact.notRecipient": "Není mezi uloženými příjemci",
} as const;

export const en = {
  "agendaImpact.enrollment": "Placement",
  "agendaImpact.timetable": "Lessons",
  "agendaImpact.assignments": "Assignments",
  "agendaImpact.forms": "Forms",
  "agendaImpact.calendar": "Calendar",
  "agendaImpact.show": "Review related records",
  "agendaImpact.refresh":
    "Refresh the main enrollment preview. These related records can no longer be treated as a current check.",
  "agendaImpact.ownScope":
    "Only your records are included. Records by other authors have not been checked here.",
  "agendaImpact.allScope": "Records by all authors are included within the scope of this check.",
  "agendaImpact.empty": "No related records were found within this scope",
  "agendaImpact.unknownStudent": "Student name unavailable",
  "agendaImpact.joining": "Joining the destination group",
  "agendaImpact.leaving": "Leaving the original group",
  "agendaImpact.recipient": "Included in saved recipients",
  "agendaImpact.notRecipient": "Not included in saved recipients",
} satisfies MessageShape<typeof cs>;
