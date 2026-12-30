import type { MessageShape } from "@bod/core";

export const cs = {
  "publication.setPeriod": "Nastavit platnost",
  "publication.periodFirst": "Nejprve nastavte platnost rozvrhu",
  "publication.checkHint": "Kontrola ověřuje, zda lze rozvrh vydat pro vybrané období.",
  "publication.periodHint":
    "Zvolte začátek ve školním roce. Konec můžete nechat prázdný. Po uložení se kolize přepočítají. Rozvrh zůstane návrhem.",
  "publication.provisional": "Předběžné nálezy před nastavením platnosti",
  "publication.provisionalHint":
    "Některé střety mohou po nastavení období zmizet. Než přesunete hodiny, zkontrolujte platnost.",
  "snapshots.hint":
    "Porovnejte dva stavy rozvrhu. Můžete vybrat i jinou variantu. Uložení snímku hodiny nezmění.",
  "snapshots.sameRevision": "Aktuální stav už má uložený snímek.",
  "snapshots.nextEdit":
    "Upravte rozvrh a pak uložte nový snímek. Porovnat můžete i jinou variantu.",
  "snapshots.people": "Možný dopad na výuku",
  "snapshots.peopleCount": "Vyučující ({{teachers}}), žáci ({{students}})",
  "snapshots.reason.different_period": "Varianty platí pro různá období.",
  "snapshots.reason.different_timezone": "Plány používají různá časová pásma.",
  "snapshots.reason.different_scoring_rules": "Liší se pravidla hodnocení rozvrhu.",
  "snapshots.reason.different_calendar_or_grid": "Změnil se kalendář nebo zvonění.",
  "snapshots.reason.different_population_or_workloads": "Liší se složení skupin nebo úvazky.",
  "snapshots.reason.incomplete_data": "Chybí údaje pro úplné hodnocení rozvrhu.",
  "snapshots.reason.lineage_unavailable":
    "Nelze spolehlivě přiřadit všechny záznamy mezi variantami.",
  "snapshots.beforeTime": "Původní termín",
  "snapshots.afterTime": "Nový termín",
  "snapshots.assigned": "Výuka",
  "snapshots.reference": "Názvy a časy zvonění vycházejí z nynějších údajů variant.",
  "snapshots.earlier": "Druhý snímek je starší. Změny čtěte od prvního snímku ke druhému.",
  "snapshots.reverse": "Prohodit snímky",
  "snapshots.capture": "Uložit aktuální snímek",
  "snapshots.same": "Historie této varianty",
  "snapshots.saved": "Uložený snímek z {{date}}",
  "snapshots.current": "{{label}}, aktuální stav",
  "snapshots.needSecond": "Pro porovnání uložte ještě druhý stav nebo vyberte jinou variantu.",
  "snapshots.before": "Původní snímek",
  "snapshots.after": "Nový snímek",
  "snapshots.readOnly":
    "Pro porovnání potřebujete dva uložené snímky. O jejich vytvoření požádejte rozvrháře.",
  "snapshots.empty":
    "Uložte výchozí stav. Po úpravě rozvrhu sem přijďte uložit druhý snímek a uvidíte, koho se změny týkají.",
  "snapshots.limited":
    "Snímky nemají úplné vazby nebo srovnatelné skórování. Rozdíly nepředstavují úplné hodnocení kvality.",
  "snapshots.metrics": "Rozdíly ukazatelů",
  "snapshots.fields": "Změněná pole",
  "snapshots.value": "{{before}} → {{after}}",
  "version.name": "Název varianty",
  "version.bellSchedule": "Zvonění",
  "version.from": "První den platnosti",
  "version.to": "Poslední den platnosti",
  "version.distanceModel": "Model přesunů mezi učebnami",
  "version.description":
    "Zvolte zvonění a období, ve kterém má rozvrh platit. Zveřejnění proběhne samostatně až po kontrole.",
  "replacement.open": "Nahradit zveřejněný rozvrh",
  "replacement.previewAction": "Náhled nahrazení",
  "replacement.hint":
    "Zveřejní nový rozvrh a společně upraví platnost původního. Zápisy a docházka se zachovají.",
  "replacement.original": "Původní rozvrh",
  "replacement.new": "Nový rozvrh",
  "replacement.empty": "V tomto období není žádný zveřejněný rozvrh k nahrazení.",
  "replacement.mapping": "Návaznost existujících hodin",
  "replacement.mappingHint":
    "Vyberte odpovídající hodinu stejné skupiny a předmětu. Nejbližší termíny jsou první. Pokud výuka nepokračuje, můžete ji ponechat v historii.",

  "replacement.outcome": "Podoba hodin po převodu ({{count}})",
  "replacement.previous": "Před převodem",
  "replacement.result": "Po převodu",
  "replacement.incomplete":
    "U některých hodin chybí výsledný termín. Obnovte náhled před potvrzením.",
  "replacement.unknownRoom": "Název učebny není k dispozici",
  "replacement.unknownTeacher": "Jméno učitele není k dispozici",
  "replacement.changed": "Se změnou výuky",
  "replacement.transfers": "Převáděné výskyty hodin",
  "replacement.retirements": "Hodiny zachované v historii",
  "replacement.automatic": "Automaticky přiřazeno ({{term}})",
  "replacement.choose": "Vyberte nový termín nebo ponechte hodinu v historii",
  "replacement.retire": "Zachovat jako ukončenou hodinu",
  "replacement.acknowledge": "Zkontroloval/a jsem období změny a návaznost existujících hodin.",
  "replacement.confirm": "Potvrdit nahrazení",
  "replacement.lesson": "{{subject}}, {{group}}, {{time}}",
  "replacement.reason.partial_interval_unsupported":
    "Tento rozsah nahrazení zatím není podporovaný.",
  "replacement.reason.history_requires_mapping":
    "Některé zapsané hodiny potřebují výslovně přiřadit návaznost.",
  "replacement.reason.history_timezone_mismatch":
    "Původní a nový rozvrh používají odlišná časová pásma.",
  "replacement.reason.substitution_slot_unavailable":
    "Pro některou změněnou hodinu chybí odpovídající čas ve zvonění.",
  "review.repeatedFinding": "Opakování nálezu v období výuky: {{count}}",
  "review.blockersHint":
    "Tyto problémy brání zveřejnění. Otevřete konkrétní výuku nebo podklad a opravte jej.",
  "review.warningsHint":
    "Tyto podmínky nelze z dostupných údajů plně ověřit. Před zveřejněním je posuďte.",
  "review.preferencesHint":
    "Jde o nesplněná přání, nikoli překážky zveřejnění. Zvažte jejich dopad na žáky a vyučující.",
  "review.noWarnings": "Žádné další podmínky k posouzení.",
  "review.noPreferences": "Kontrola nenašla nesplněné preference.",
  "review.noBlockingFindings":
    "Kontrola nenašla blokující problémy. Doporučení a neověřené údaje mají vlastní přehled.",
  "review.requiredFixes": "Nutné opravit",
  "review.needsReview": "Vyžaduje posouzení",
  "publication.relatedTeaching": "Další dotčená výuka: {{subject}}",
  "publication.reason.version_not_draft": "Varianta již není pracovní návrh",
  "publication.reason.validity_start": "Chybí správný začátek platnosti",
  "publication.reason.validity_end": "Neplatný konec platnosti",
  "publication.reason.version_overlap": "Období se překrývá se zveřejněným rozvrhem",
  "publication.reason.cycle_incomplete": "Není dokončené opakování týdnů",
  "publication.reason.calendar_incomplete": "Není připravený celý kalendář výuky",
  "publication.reason.calendar_cycle": "Kalendář neodpovídá opakování týdnů",
  "publication.reason.assignments_missing": "Chybí úvazky",
  "publication.reason.teacher_invalid": "Vyučující není dostupný pro tuto výuku",
  "publication.reason.entry_resource": "Hodina používá nedostupný podklad",
  "publication.reason.assignment_school_year": "Úvazek patří do jiného školního roku",
  "publication.blockers": "Překážky zveřejnění",
  "publication.blockerCount": "Překážky zveřejnění: {{count}}",
  "publication.warningCount": "Upozornění: {{count}}",
  "publication.reviewNotes": "Upozornění a preference",
  "publication.checksIncomplete": "Kontrola ještě není dokončená",
  "publication.confirmTitle": "Zveřejnit stálý rozvrh",
  "publication.confirmHint":
    "Ověřte variantu a období. Potvrzením se rozvrh zpřístupní oprávněným žákům, rodičům a učitelům.",
  "publication.plan": "Plán výuky",
  "publication.assignments": "Úvazky",
  "publication.entries": "Umístění v cyklu",
  "publication.schoolYearStart": "Od začátku školního roku",
  "publication.schoolYearEnd": "Do konce školního roku",
  "publication.effectsTitle": "Co se zveřejněním změní",
  "publication.effects":
    "Varianta, její plán výuky, zvonění a případný model přesunů se uzamknou. Další trvalé úpravy připravíte v kopii; zveřejnění samo neukončí jinou platnou variantu.",
  "publication.substitutionHint":
    "Změny jednotlivých termínů potom řešte v Suplování, nikoli přepisem stálého rozvrhu.",
  "publication.acknowledge": "Upozornění jsem prošel/prošla a chci s nimi rozvrh zveřejnit.",
  "publication.acknowledgeRequired": "Před zveřejněním potvrďte kontrolu upozornění.",
  "publication.returnToReview": "Vrátit se ke kontrole",
  "publication.chooseValidity": "V tomto období už platí jiný rozvrh",
  "publication.overlapHandoff":
    "V nastavení změňte období platnosti. Pokud potřebujete nahradit stávající rozvrh, požádejte o to osobu s oprávněním zveřejňovat rozvrhy.",
  "publication.overlapHint":
    "V nastavení změňte období platnosti. Pokud má nový rozvrh navázat na původní, nejprve zkontrolujte náhled nahrazení.",
  "publication.validityAndIssues": "Období a chyby návrhu",
  "publication.externalConflicts": "Střety mezi rozvrhy",
  "publication.externalConflictsHint":
    "Každý střet zahrnuje hodinu z jiného rozvrhu. Po úpravě období nebo v náhledu nahrazení znovu ověřte, které střety zůstávají.",
  "publication.onlyOverlap":
    "Uvnitř návrhu kontrola nenašla chyby bránící zveřejnění. Před zveřejněním vyřešte překryv s platným rozvrhem.",
  "publication.additionalIssues": "Kromě překryvu období je potřeba vyřešit i tyto nálezy.",
  "compare.open": "Porovnat varianty",
  "compare.title": "Porovnání variant rozvrhu",
  "compare.hint":
    "Porovnání je pouze ke čtení a pracuje s aktuálními daty dvou variant stejného plánu. Žádné hodiny se nepřesouvají.",
  "compare.before": "Výchozí varianta",
  "compare.after": "Porovnávaná varianta",
  "compare.choose": "Vyberte variantu",
  "compare.needTwo": "Pro porovnání potřebujete dvě varianty stejného plánu.",
  "compare.loading": "Načítám obě varianty…",
  "compare.rangeBefore": "Platnost výchozí varianty",
  "compare.rangeAfter": "Platnost porovnávané varianty",
  "compare.openStart": "Bez začátku",
  "compare.openEnd": "Bez konce",
  "compare.filter": "Zobrazit změny",
  "compare.all": "Všechny změny: {{count}}",
  "compare.added": "Přidáno",
  "compare.removed": "Odebráno",
  "compare.changed": "Změněno",
  "compare.record": "Položka",
  "compare.pageRange":
    "Změny {{first}} až {{last}} z {{total}}. Počty u výuky zahrnují načtené změny.",
  "compare.group": "{{name}} ({{count}})",
  "compare.yes": "Ano",
  "compare.no": "Ne",
  "compare.noChanges": "V tomto výběru nejsou změny umístění.",
  "compare.absent": "Hodina není ve variantě",
  "compare.approximate": "Orientační spárování",
  "compare.matchingHint":
    "Hodiny stejného úvazku a týdne párujeme nejprve podle času. Více opakovaných hodin bez společné identity je spárováno orientačně. Jde o porovnání aktuálních dat, nikoli historický audit změn úvazků.",
  "compare.type": "Změna",
} as const;

export const en = {
  "publication.setPeriod": "Set validity dates",
  "publication.periodFirst": "Set the timetable dates first",
  "publication.checkHint":
    "This check determines whether the timetable can be published for the selected period.",
  "publication.periodHint":
    "Choose a start date within the school year. The end date is optional. Saving recalculates conflicts and keeps the timetable in draft.",
  "publication.provisional": "Preliminary findings before setting the dates",
  "publication.provisionalHint":
    "Some conflicts may disappear once dates are set. Check the dates before moving lessons.",
  "snapshots.hint":
    "Compare two saved timetables. You can also choose another version. Saving a snapshot leaves lessons unchanged.",
  "snapshots.sameRevision": "The current version already has a snapshot.",
  "snapshots.nextEdit":
    "Edit the timetable and capture another snapshot, or compare with a different version.",
  "snapshots.people": "Potential teaching impact",
  "snapshots.peopleCount": "Teachers ({{teachers}}), students ({{students}})",
  "snapshots.reason.different_period": "The versions cover different periods.",
  "snapshots.reason.different_timezone": "The plans use different time zones.",
  "snapshots.reason.different_scoring_rules": "The scoring rules differ.",
  "snapshots.reason.different_calendar_or_grid": "The calendar or bell schedule changed.",
  "snapshots.reason.different_population_or_workloads":
    "Group membership or teaching loads differ.",
  "snapshots.reason.incomplete_data": "Some data needed for a full evaluation is missing.",
  "snapshots.reason.lineage_unavailable":
    "Some records cannot be matched reliably across versions.",
  "snapshots.beforeTime": "Original time",
  "snapshots.afterTime": "New time",
  "snapshots.assigned": "Assignment",
  "snapshots.reference": "Names and bell times use the current version details.",
  "snapshots.earlier":
    "The second snapshot is older. Changes are shown from the first snapshot to the second.",
  "snapshots.reverse": "Swap snapshots",
  "snapshots.capture": "Capture current snapshot",
  "snapshots.same": "History of this version",
  "snapshots.saved": "Snapshot saved on {{date}}",
  "snapshots.current": "{{label}}, current state",
  "snapshots.needSecond": "Save a second snapshot or choose another version to compare.",
  "snapshots.before": "Before snapshot",
  "snapshots.after": "After snapshot",
  "snapshots.readOnly":
    "Comparison requires two saved snapshots. Ask a timetable editor to capture them.",
  "snapshots.empty":
    "Capture the starting point. After editing the timetable, return here to capture a second snapshot and see who is affected.",
  "snapshots.limited":
    "These snapshots lack complete lineage or comparable scoring. The differences are not a complete quality assessment.",
  "snapshots.metrics": "Metric differences",
  "snapshots.fields": "Changed fields",
  "snapshots.value": "{{before}} → {{after}}",
  "version.name": "Version name",
  "version.bellSchedule": "Bell schedule",
  "version.from": "First valid day",
  "version.to": "Last valid day",
  "version.distanceModel": "Travel model between rooms",
  "version.description":
    "Choose the bell schedule and the dates when this timetable applies. Publishing is a separate step after review.",
  "replacement.open": "Replace published timetable",
  "replacement.previewAction": "Preview replacement",
  "replacement.hint":
    "Publish the new timetable and update the previous validity together. Journal entries and attendance are preserved.",
  "replacement.original": "Previous timetable",
  "replacement.new": "New timetable",
  "replacement.empty": "No published timetable overlaps this period.",
  "replacement.mapping": "Existing lesson continuity",
  "replacement.mappingHint":
    "Choose a lesson with the same group and subject. The closest dates come first. If teaching has ended, keep the lesson in the history.",

  "replacement.outcome": "Lessons after transfer ({{count}})",
  "replacement.previous": "Before transfer",
  "replacement.result": "After transfer",
  "replacement.incomplete":
    "Some lessons have no resulting time. Refresh the preview before confirming.",
  "replacement.unknownRoom": "Room name unavailable",
  "replacement.unknownTeacher": "Teacher name unavailable",
  "replacement.changed": "Modified lesson",
  "replacement.transfers": "Transferred lesson occurrences",
  "replacement.retirements": "Lessons retained in history",
  "replacement.automatic": "Matched automatically ({{term}})",
  "replacement.choose": "Choose a new time or keep this lesson in the history",
  "replacement.retire": "Retain as a retired lesson",
  "replacement.acknowledge":
    "I have reviewed the affected period and the continuity of existing lessons.",
  "replacement.confirm": "Confirm replacement",
  "replacement.lesson": "{{subject}}, {{group}}, {{time}}",
  "replacement.reason.partial_interval_unsupported":
    "This replacement interval is not supported yet.",
  "replacement.reason.history_requires_mapping":
    "Some recorded lessons require an explicit mapping.",
  "replacement.reason.history_timezone_mismatch":
    "The previous and new timetable use different time zones.",
  "replacement.reason.substitution_slot_unavailable":
    "A changed lesson has no matching bell schedule time.",
  "review.repeatedFinding": "Repetitions during the teaching period: {{count}}",
  "review.blockersHint":
    "These problems prevent publication. Open the relevant teaching or input and correct it.",
  "review.warningsHint":
    "The available data cannot fully verify these conditions. Review them before publishing.",
  "review.preferencesHint":
    "These are unmet preferences, not publication blockers. Consider their impact on students and teachers.",
  "review.noWarnings": "No further conditions require review.",
  "review.noPreferences": "The checks found no unmet preferences.",
  "review.noBlockingFindings":
    "No blocking findings. Recommendations and unverified inputs have separate views.",
  "review.requiredFixes": "Required fixes",
  "review.needsReview": "Requires review",
  "publication.relatedTeaching": "Other affected teaching: {{subject}}",
  "publication.reason.version_not_draft": "This version is no longer a draft",
  "publication.reason.validity_start": "The validity start needs correction",
  "publication.reason.validity_end": "The validity end is invalid",
  "publication.reason.version_overlap": "The period overlaps a published timetable",
  "publication.reason.cycle_incomplete": "Week repetition is incomplete",
  "publication.reason.calendar_incomplete": "The teaching calendar is incomplete",
  "publication.reason.calendar_cycle": "The calendar does not match week repetition",
  "publication.reason.assignments_missing": "Teaching assignments are missing",
  "publication.reason.teacher_invalid": "The teacher is unavailable for this teaching",
  "publication.reason.entry_resource": "A lesson uses an unavailable record",
  "publication.reason.assignment_school_year": "An assignment belongs to another school year",
  "publication.blockers": "Publication blockers",
  "publication.blockerCount": "Publication blockers: {{count}}",
  "publication.warningCount": "Warnings: {{count}}",
  "publication.reviewNotes": "Warnings and preferences",
  "publication.checksIncomplete": "The checks have not finished",
  "publication.confirmTitle": "Publish the regular timetable",
  "publication.confirmHint":
    "Review the version and dates. Confirmation makes this timetable available to authorised students, parents and teachers.",
  "publication.plan": "Teaching plan",
  "publication.assignments": "Teaching assignments",
  "publication.entries": "Placements in the cycle",
  "publication.schoolYearStart": "From the start of the school year",
  "publication.schoolYearEnd": "Until the end of the school year",
  "publication.effectsTitle": "What publishing changes",
  "publication.effects":
    "This version, its teaching plan, bell schedule and optional transfer model will be locked. Prepare later permanent edits in a copy; publishing does not end another valid version automatically.",
  "publication.substitutionHint":
    "Handle changes to individual dates in Substitutions instead of overwriting the regular timetable.",
  "publication.acknowledge":
    "I reviewed the warnings and want to publish this timetable with them.",
  "publication.acknowledgeRequired": "Confirm that you reviewed the warnings before publishing.",
  "publication.returnToReview": "Return to review",
  "publication.chooseValidity": "Another timetable already covers this period",
  "publication.overlapHandoff":
    "Change the effective dates in the draft settings. To replace the existing timetable, ask someone with permission to publish timetables.",
  "publication.overlapHint":
    "Change the effective dates in the draft settings. To replace the existing timetable, review the replacement preview first.",
  "publication.validityAndIssues": "Dates and draft issues",
  "publication.externalConflicts": "Conflicts between timetables",
  "publication.externalConflictsHint":
    "Each conflict involves a lesson from another timetable. Check which conflicts remain after changing the dates or in the replacement preview.",
  "publication.onlyOverlap":
    "No blocking issues were found within the draft. Resolve the overlap with the published timetable before publishing.",
  "publication.additionalIssues": "Resolve these issues in addition to the overlapping dates.",
  "compare.open": "Compare drafts",
  "compare.title": "Compare timetable versions",
  "compare.hint":
    "This read-only comparison uses the current data of two versions of the same plan. No lessons are moved.",
  "compare.before": "Base version",
  "compare.after": "Compared version",
  "compare.choose": "Choose a version",
  "compare.needTwo": "Comparison requires two versions of the same plan.",
  "compare.loading": "Loading both versions…",
  "compare.rangeBefore": "Base validity",
  "compare.rangeAfter": "Compared validity",
  "compare.openStart": "Open start",
  "compare.openEnd": "Open end",
  "compare.filter": "Show changes",
  "compare.all": "All changes: {{count}}",
  "compare.added": "Added",
  "compare.removed": "Removed",
  "compare.changed": "Changed",
  "compare.record": "Item",
  "compare.pageRange":
    "Changes {{first}} to {{last}} of {{total}}. Counts by assignment include loaded changes.",
  "compare.group": "{{name}} ({{count}})",
  "compare.yes": "Yes",
  "compare.no": "No",
  "compare.noChanges": "No placement changes in this selection.",
  "compare.absent": "Lesson absent from version",
  "compare.approximate": "Approximate pairing",
  "compare.matchingHint":
    "Lessons of the same assignment and cycle week are matched by time first. Repeated lessons without a shared identity are paired approximately. This compares current data, not a historical audit of assignment changes.",
  "compare.type": "Change",
} satisfies MessageShape<typeof cs>;
