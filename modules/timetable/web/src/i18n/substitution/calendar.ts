import type { MessageShape } from "@bod/core";

export const cs = {
  "eventImpact.roomLabel": "učebna {{name}}",
  "eventImpact.groupsAffected": "Dotčené skupiny {{groups}}, hodiny {{lessons}}",
  "eventImpact.blockedMove":
    "Přestup je zablokovaný. Důvody najdete v náhledu zařazení ({{count}}).",
  "eventImpact.substitutions": "Zkontrolujte naplánovaná suplování ({{count}})",
  "eventImpact.substitution": "Suplování",
  "eventImpact.adjusted": "Změněná hodina",
  "eventImpact.teacherChange": "{{to}} místo {{from}}",
  "eventImpact.lessonCaption": "{{subject}}, {{group}}",
  "eventImpact.previewTitle": "Dopad akce do výuky",
  "eventImpact.teachingKind": "Druh výuky",
  "eventImpact.intervalLimit": "Tento náhled podporuje jednotlivou akci dlouhou nejvýše 31 dní.",
  "eventImpact.notActive": "Tyto změny už nejsou aktivní. Obnovte historii rozhodnutí.",
  "eventImpact.title": "Školní akce",
  "eventImpact.hint":
    "Zkontrolujte dopad akce a vyberte konkrétní hodiny ke zrušení. Akce sama výuku neruší.",
  "eventImpact.access": "Správa dopadů vyžaduje oprávnění spravovat školní akce",
  "eventImpact.period": "Období kontroly",
  "eventImpact.invalidPeriod": "Vyberte platné období do 93 dní v dostupném rozsahu.",
  "eventImpact.noEvents": "V období nejsou dostupné školní akce.",
  "eventImpact.onlyDate": "Změny se týkají jen tohoto termínu.",
  "eventImpact.check": "Ověřit vybrané hodiny",
  "eventImpact.verified": "Hodiny lze zrušit. Změny se projeví až po potvrzení.",
  "eventImpact.alreadyApplied":
    "Pro tento termín už byly změny provedeny. Najdete je v historii níže.",
  "eventImpact.notEligible": "Pro tento termín nejsou žádné hodiny, které lze zrušit.",
  "eventImpact.readOnly": "Ke zrušení hodin potřebujete oprávnění k suplování.",
  "eventImpact.open": "Zkontrolovat dopad do výuky",
  "eventImpact.back": "Zpět",
  "eventImpact.allDay": "Celý den",
  "eventImpact.search": "Název nebo místo",
  "eventImpact.noMatches": "Žádná akce neodpovídá hledání.",
  "eventImpact.coverage": "Co kontrola zahrnuje",
  "eventImpact.empty": "V tomto termínu nejsou dotčené hodiny.",
  "eventImpact.draft": "Koncept akce",
  "eventImpact.cancelled": "Zrušená akce",
  "eventImpact.confirm": "Potvrdit zrušení vybraných hodin",
  "eventImpact.confirmHint":
    "Zrušíte konkrétní termíny výuky ({{count}}). Původní změny server zaznamená pro případné vrácení.",
  "eventImpact.permanentUnaffected": "Trvalý rozvrh se tímto krokem nemění.",
  "eventImpact.cancelSelected": "Zrušit vybrané hodiny",
  "eventImpact.reason": "Důvod změny",
  "eventImpact.revert": "Vrátit změny výuky",
  "eventImpact.revertHint":
    "Server obnoví stav před tímto rozhodnutím. Pokud byly hodiny mezitím změněné nebo už nelze obnovit mimořádnou výuku bez kolize, vrácení odmítne.",
  "eventImpact.saved": "Změna byla provedena. Dotčených záznamů výuky: {{count}}.",
  "eventImpact.incomplete": "Náhled nepokrývá veškerou dotčenou výuku. Zrušení nelze potvrdit.",
  "eventImpact.attendanceIncluded": "Náhled zahrnuje vazby na třídnici a docházku.",
  "eventImpact.attendanceUnchecked": "Údaje třídnice nejsou součástí tohoto náhledu.",
  "eventImpact.reservationsIncluded":
    "Náhled zahrnuje související rezervace. Tato akce rezervace neruší.",
  "eventImpact.reservationsUnchecked": "Rezervace nejsou součástí tohoto náhledu.",
  "eventImpact.restricted": "Některé související údaje jsou omezené vaším oprávněním.",
  "eventImpact.unavailable":
    "Server tento náhled nyní neumožňuje potvrdit. Zkontrolujte stav akce, rozsah výuky a historii změn níže.",
  "eventImpact.stale": "Podklady se změnily. Zrušte výběr a zkontrolujte aktuální náhled.",
  "eventImpact.selection": "Vybrané hodiny: {{count}}",
  "eventImpact.selectionHint":
    "V jednom kroku lze vybrat nejvýše {{limit}} hodin. Hodiny, kterých se účastní jen část dotčených žáků, zůstávají beze změny.",
  "eventImpact.lessons": "Pravidelná výuka ({{count}})",
  "eventImpact.extras": "Mimořádná výuka ({{count}})",
  "eventImpact.students": "Dotčených žáků: {{count}}",
  "eventImpact.past": "Již zahájenou výuku tímto postupem zrušit nelze.",
  "eventImpact.partial": "Akce se týká jen části žáků. Celá hodina se neruší.",
  "eventImpact.selectLesson": "Vybrat tento termín ke zrušení",
  "eventImpact.selectExtra": "Vybrat mimořádnou výuku ke zrušení",
  "eventImpact.extraRecorded": "Mimořádná výuka už má zápis v třídnici.",
  "eventImpact.extraPermission":
    "Tato změna mimořádné výuky vyžaduje oprávnění k jejímu schvalování.",
  "eventImpact.review": "Zkontrolovat vybranou změnu",
  "eventImpact.clearSelection": "Zrušit výběr",
  "eventImpact.history": "Provedené změny výuky",
  "eventImpact.historyHint":
    "Před úpravou termínu, příjemců nebo zrušením akce nejprve vraťte její aktivní změny výuky.",
  "eventImpact.noDecisions": "Kvůli této akci zatím nebyla změněná výuka",
  "eventImpact.applied": "Změny jsou aktivní",
  "eventImpact.reverted": "Změny byly vrácené",
  "eventImpact.changeCount": "Změněných záznamů výuky: {{count}}",
  "eventImpact.enrollmentTitle": "Dopad zařazení do výuky",
  "eventImpact.enrollmentHint":
    "Informativní náhled změny účastníků konkrétních hodin. Nepřepisuje rozvrh a nenahrazuje potvrzení přesunu žáků.",
  "eventImpact.showEnrollment": "Zkontrolovat dotčenou výuku",
  "eventImpact.hideEnrollment": "Skrýt dotčenou výuku",
  "eventImpact.refreshEnrollment": "Nejprve obnovte náhled zařazení žáků.",
  "eventImpact.incompleteEnrollment":
    "Rozvrh nepokrývá celé zvolené období. Zobrazené hodiny nejsou úplným přehledem všech dopadů.",
  "eventImpact.noAffectedEnrollment": "V ověřeném rozsahu nejsou dotčené hodiny",
  "eventImpact.membershipCounts":
    "Odcházejících žáků: {{leaving}}, přicházejících žáků: {{joining}}",
  "eventImpact.conflict":
    "Hodiny byly mezitím upravené nebo je nelze obnovit bez kolize. Načtěte aktuální stav.",
  "eventImpact.invalidSelection":
    "Výběr už neodpovídá dostupným hodinám. Načtěte náhled a vyberte je znovu.",
} as const;

export const en = {
  "eventImpact.roomLabel": "room {{name}}",
  "eventImpact.groupsAffected": "{{groups}} groups, {{lessons}} lessons",
  "eventImpact.blockedMove":
    "The transfer is blocked. Review the enrollment preview for details ({{count}}).",
  "eventImpact.substitutions": "Scheduled substitutions to check ({{count}})",
  "eventImpact.substitution": "Substitution",
  "eventImpact.adjusted": "Changed lesson",
  "eventImpact.teacherChange": "{{to}} covering for {{from}}",
  "eventImpact.lessonCaption": "{{subject}}, {{group}}",
  "eventImpact.previewTitle": "Event impact on teaching",
  "eventImpact.teachingKind": "Teaching type",
  "eventImpact.intervalLimit": "This preview supports a single event lasting up to 31 days.",
  "eventImpact.notActive": "These changes are no longer active. Refresh the decision history.",
  "eventImpact.title": "School events",
  "eventImpact.hint":
    "Review the event impact and select specific lessons to cancel. An event does not cancel teaching automatically.",
  "eventImpact.access": "Managing event impacts requires permission to manage school events",
  "eventImpact.period": "Review period",
  "eventImpact.invalidPeriod": "Select a valid period of up to 93 days within the available range.",
  "eventImpact.noEvents": "There are no school events available in this period.",
  "eventImpact.onlyDate": "Changes only affect this occurrence.",
  "eventImpact.check": "Check selected lessons",
  "eventImpact.verified": "These lessons can be cancelled. Changes take effect after confirmation.",
  "eventImpact.alreadyApplied":
    "Changes for this date have already been applied. See the history below.",
  "eventImpact.notEligible": "No lessons can be cancelled for this date.",
  "eventImpact.readOnly": "You need substitution rights to cancel lessons.",
  "eventImpact.open": "Review teaching impact",
  "eventImpact.back": "Back",
  "eventImpact.allDay": "All day",
  "eventImpact.search": "Event or location",
  "eventImpact.noMatches": "No matching events.",
  "eventImpact.coverage": "What the check includes",
  "eventImpact.empty": "No lessons affected on this date.",
  "eventImpact.draft": "Draft event",
  "eventImpact.cancelled": "Cancelled event",
  "eventImpact.confirm": "Confirm cancellation of selected lessons",
  "eventImpact.confirmHint":
    "Cancel specific teaching occurrences ({{count}}). The server records their previous state for possible restoration.",
  "eventImpact.permanentUnaffected": "This action does not change the permanent timetable.",
  "eventImpact.cancelSelected": "Cancel selected lessons",
  "eventImpact.reason": "Reason for change",
  "eventImpact.revert": "Restore teaching changes",
  "eventImpact.revertHint":
    "The server restores the state before this decision. It refuses restoration if lessons have since changed or an extra lesson can no longer be restored without conflicts.",
  "eventImpact.saved": "Change applied. Teaching records affected: {{count}}.",
  "eventImpact.incomplete":
    "The preview does not cover all affected teaching. Cancellation cannot be confirmed.",
  "eventImpact.attendanceIncluded": "The preview includes links to the classbook and attendance.",
  "eventImpact.attendanceUnchecked": "Classbook data is not included in this preview.",
  "eventImpact.reservationsIncluded":
    "The preview includes related reservations. This action does not cancel reservations.",
  "eventImpact.reservationsUnchecked": "Reservations are not included in this preview.",
  "eventImpact.restricted": "Your permissions restrict some related information.",
  "eventImpact.unavailable":
    "The server does not currently allow confirmation. Check the event status, teaching coverage and change history below.",
  "eventImpact.stale":
    "The underlying data changed. Clear the selection and review the current preview.",
  "eventImpact.selection": "Selected lessons: {{count}}",
  "eventImpact.selectionHint":
    "Select up to {{limit}} lessons per action. Lessons attended by only some affected students remain unchanged.",
  "eventImpact.lessons": "Regular teaching ({{count}})",
  "eventImpact.extras": "Extra teaching ({{count}})",
  "eventImpact.students": "Affected students: {{count}}",
  "eventImpact.past":
    "Teaching that has already started cannot be cancelled through this workflow.",
  "eventImpact.partial": "The event affects only some students. The whole lesson is not cancelled.",
  "eventImpact.selectLesson": "Select this occurrence for cancellation",
  "eventImpact.selectExtra": "Select this extra lesson for cancellation",
  "eventImpact.extraRecorded": "This extra lesson already has a classbook entry.",
  "eventImpact.extraPermission":
    "Changing this extra lesson requires permission to approve extra teaching.",
  "eventImpact.review": "Review selected change",
  "eventImpact.clearSelection": "Clear selection",
  "eventImpact.history": "Applied teaching changes",
  "eventImpact.historyHint":
    "Restore active teaching changes before changing the event time, recipients or cancelling the event.",
  "eventImpact.noDecisions": "No teaching changes have been applied for this event",
  "eventImpact.applied": "Changes active",
  "eventImpact.reverted": "Changes restored",
  "eventImpact.changeCount": "Changed teaching records: {{count}}",
  "eventImpact.enrollmentTitle": "Enrollment impact on teaching",
  "eventImpact.enrollmentHint":
    "An informational preview of changes to lesson participants. It does not rewrite the timetable or replace confirmation of the student transfer.",
  "eventImpact.showEnrollment": "Review affected teaching",
  "eventImpact.hideEnrollment": "Hide affected teaching",
  "eventImpact.refreshEnrollment": "Refresh the student enrollment preview first.",
  "eventImpact.incompleteEnrollment":
    "The timetable does not cover the whole period. The displayed lessons are not a complete list of impacts.",
  "eventImpact.noAffectedEnrollment": "No affected lessons in the reviewed scope",
  "eventImpact.membershipCounts": "Students leaving: {{leaving}}, students joining: {{joining}}",
  "eventImpact.conflict":
    "Lessons have since changed or cannot be restored without conflicts. Reload the current state.",
  "eventImpact.invalidSelection":
    "The selection no longer matches available lessons. Reload the preview and select them again.",
} satisfies MessageShape<typeof cs>;
