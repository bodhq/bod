import type { MessageShape } from "@bod/core";

export const cs = {
  "review.publishedStep": "Vydáno",
  "review.archivedStep": "Uzavřeno",
  "review.limited": "Některé údaje o složení skupin nebo učebnách nejsou pro kontrolu dostupné.",
  "review.errors": "Zjištěné problémy",
  "review.archivedTitle": "Uzavřený rozvrh",
  "review.openWeek": "Otevřít první týden platnosti",
  "review.historicalFindings":
    "Upozornění k této variantě. Případné změny připravte v nové pracovní kopii.",
  "review.warningCount": "Doplňující upozornění ({{count}})",
  "review.externalLesson": "Kolize zahrnuje i další výuku mimo tuto pracovní variantu.",
  "review.readyToApply": "Změnu lze uložit",
  "review.conflict": "Rozvrh se mezitím změnil",
  "review.reloadHint":
    "Vaše změna se neuložila. Načtěte aktuální rozvrh a znovu zkontrolujte umístění.",
  "review.recheck": "Porovnejte umístění. Před uložením znovu zkontrolujte dopad změny.",
  "review.chooseAgain": "Tuto změnu je potřeba připravit znovu v aktuálním rozvrhu.",
  "review.removed":
    "Vybraná hodina už v rozvrhu není. Vraťte se do rozvrhu a vyberte jinou hodinu.",
  "review.current": "Aktuální umístění",
  "review.proposal": "Váš návrh",
  "review.backToPlan": "Zpět do rozvrhu",
  "review.changeCount": "Změn: {{count}}",
  "review.changes": "Co se změní",
  "review.change.added": "Nové umístění",
  "review.change.removed": "Odebrání hodiny",
  "review.change.changed": "Změna umístění",
  "review.fullImpact": "Celý rozsah a podrobnosti kontroly",
  "review.editPlacement": "Upravit umístění",
  "review.timeRange": "{{from}}–{{to}}",
  "review.publishedTitle": "Zveřejněný rozvrh",
  "review.reason.invalid_start": "Doplňte první den platnosti ve vybraném školním roce.",
  "review.reason.invalid_end":
    "Poslední den platnosti musí následovat po začátku a patřit do vybraného školního roku.",
  "review.reason.version_overlap":
    "Ve zvoleném období už platí jiná varianta. Upravte období, nebo nejprve uzavřete její platnost.",
  "review.reason.calendar_missing":
    "Chybí úplný kalendář výuky. Připravte týdny podle nastaveného opakování.",
  "review.reason.calendar_cycle":
    "Kalendář používá starší opakování týdnů. Přepočítejte ho podle aktuálního nastavení.",
  "review.reason.assignments_missing":
    "Plán zatím nemá žádnou výuku. Zadejte předměty, skupiny, vyučující a počty hodin.",
  "review.reason.assignment_hours_missing":
    "U některé výuky chybí počet hodin. Doplňte ho v úvazcích.",
  "review.reason.workload_mismatch":
    "Rozmístění neodpovídá počtům hodin. Doplňte chybějící nebo odeberte nadbytečné hodiny.",
  "review.reason.groups_incomplete":
    "Dělení skupin nepokrývá správně žáky po celou platnost rozvrhu. Zkontrolujte složení a období.",
  "review.fix.settings": "Upravit platnost návrhu",
  "review.fix.calendar": "Otevřít kalendář",
  "review.fix.teaching": "Doplnit úvazky",
  "review.fix.versions": "Opravit rozmístění",
  "review.fix.groups": "Zkontrolovat skupiny",
  "review.title": "Výsledek kontroly",
  "review.repeat": "Zkontrolovat znovu",
  "review.volume": "Úvazky: {{assignments}} · Umístění v cyklu: {{entries}}",
  "review.clear": "Kontrola nenašla překážky, upozornění ani nesplněné preference.",
  "review.handoff": "Zveřejnění musí potvrdit někdo s oprávněním vydávat rozvrhy.",
  "review.recheckInputs": "Zveřejnění zatím není dostupné. Zopakujte kontrolu této varianty.",
  "review.close": "Zavřít kontrolu",
  "review.readOnly": "Tato varianta už není pracovní návrh. Pro další změny vytvořte kopii.",
  "review.loading": "Ověřuji, zda lze rozvrh zveřejnit…",
  "review.categoryCount": "{{label}} ({{count}})",
  "review.assessBeforePublishing": "Před zveřejněním posuďte upozornění",
  "review.ready": "Připraveno ke zveřejnění",
  "review.notReady": "Nejprve opravte chyby",
  "review.checking": "Kontroluji rozvrh…",
  "review.findings": "Co je potřeba prověřit",
  "review.error": "Chyba",
  "review.warning": "Upozornění",
  "review.openLesson": "Zobrazit hodinu",
  "review.noFindings": "Kontrola nenašla další problémy",
  "review.noFindingsHint": "Zveřejnění je možné, až projdou také kontroly úplnosti podkladů.",
  "review.partial":
    "Místní kontrola složení skupin nebo učeben není úplná. Rozhodující kontrolu před zveřejněním provádí server.",
} as const;

export const en = {
  "review.publishedStep": "Published",
  "review.archivedStep": "Archived",
  "review.limited": "Some group or room data is unavailable for these checks.",
  "review.errors": "Issues found",
  "review.archivedTitle": "Archived timetable",
  "review.openWeek": "Open the first week in effect",
  "review.historicalFindings":
    "Findings for this version. Prepare any changes in a new draft copy.",
  "review.warningCount": "Additional warnings ({{count}})",
  "review.externalLesson": "The conflict also involves teaching outside this working version.",
  "review.readyToApply": "Ready to save",
  "review.conflict": "The timetable has changed",
  "review.reloadHint":
    "Your change was not saved. Reload the timetable and check the placement again.",
  "review.recheck": "Compare the placements. Review the impact again before saving.",
  "review.chooseAgain": "Start this change again in the updated timetable.",
  "review.removed": "This lesson is no longer in the timetable. Go back and choose another lesson.",
  "review.current": "Current placement",
  "review.proposal": "Your proposal",
  "review.backToPlan": "Back to timetable",
  "review.changeCount": "Changes: {{count}}",
  "review.changes": "What will change",
  "review.change.added": "New placement",
  "review.change.removed": "Lesson removal",
  "review.change.changed": "Changed placement",
  "review.fullImpact": "Full scope and validation details",
  "review.editPlacement": "Edit placement",
  "review.timeRange": "{{from}}–{{to}}",
  "review.publishedTitle": "Published timetable",
  "review.reason.invalid_start": "Set the first valid day within the selected school year.",
  "review.reason.invalid_end":
    "The validity must end after it starts and remain within the selected school year.",
  "review.reason.version_overlap":
    "Another version already covers these dates. Adjust the dates or close that version first.",
  "review.reason.calendar_missing":
    "The teaching calendar is incomplete. Prepare the weeks using the configured pattern.",
  "review.reason.calendar_cycle":
    "The calendar uses an older weekly pattern. Recalculate it using the current settings.",
  "review.reason.assignments_missing":
    "This plan has no teaching assignments yet. Set the subjects, groups, teachers and required hours.",
  "review.reason.assignment_hours_missing":
    "Some assignments have no required hours. Complete them in teaching assignments.",
  "review.reason.workload_mismatch":
    "Placements do not match the required hours. Add missing lessons or remove excess ones.",
  "review.reason.groups_incomplete":
    "Group divisions do not cover pupils correctly throughout the timetable validity. Check membership and dates.",
  "review.fix.settings": "Edit validity dates",
  "review.fix.calendar": "Open calendar",
  "review.fix.teaching": "Complete assignments",
  "review.fix.versions": "Fix placements",
  "review.fix.groups": "Review groups",
  "review.title": "Review results",
  "review.repeat": "Check again",
  "review.volume": "Assignments: {{assignments}} · Cycle placements: {{entries}}",
  "review.clear": "No blockers, warnings or unmet preferences were found.",
  "review.handoff": "Someone with permission to publish timetables must confirm publication.",
  "review.recheckInputs": "Publishing is unavailable. Run the checks for this version again.",
  "review.close": "Close review",
  "review.readOnly": "This version is no longer a draft. Create a copy to make changes.",
  "review.loading": "Checking whether the timetable can be published…",
  "review.categoryCount": "{{label}} ({{count}})",
  "review.assessBeforePublishing": "Review warnings before publishing",
  "review.ready": "Ready to publish",
  "review.notReady": "Fix errors before publishing",
  "review.checking": "Checking timetable…",
  "review.findings": "What needs attention",
  "review.error": "Error",
  "review.warning": "Warning",
  "review.openLesson": "Show lesson",
  "review.noFindings": "No further findings",
  "review.noFindingsHint": "Publishing also requires the preparation completeness checks to pass.",
  "review.partial":
    "The local group membership or room checks are incomplete. The server performs the final checks before publishing.",
} satisfies MessageShape<typeof cs>;
