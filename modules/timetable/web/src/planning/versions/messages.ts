import type { MessageShape } from "@bod/core";
export const versionCs = {
  "replacement.open": "Nahradit zveřejněný rozvrh",
  "replacement.hint":
    "Zveřejní nový rozvrh a společně upraví platnost původního. Zápisy a docházka se zachovají.",
  "replacement.original": "Původní rozvrh",
  "replacement.new": "Nový rozvrh",
  "replacement.empty": "V tomto období není žádný zveřejněný rozvrh k nahrazení.",
  "replacement.mapping": "Návaznost existujících hodin",
  "replacement.mappingHint":
    "Přiřaďte nejednoznačné hodiny k novému rozvrhu, nebo je zachovejte jako ukončené s původní historií.",
  "replacement.transfers": "Převáděné výskyty hodin",
  "replacement.retirements": "Hodiny zachované v historii",
  "replacement.targetLesson": "Nová hodina",
  "replacement.targetDate": "Datum nové hodiny",
  "replacement.choose": "Vyberte návaznost",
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

  "review.preferenceCount": "Preference ({{count}})",
  "review.repeatedFinding": "Opakování nálezu v období výuky: {{count}}",
  "review.findingUnits":
    "Nálezy jsou seskupené podle problému. Stejná hodina se může objevit u více pravidel; opakování v dalších týdnech najdete u konkrétního nálezu.",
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
  "publication.findingCount": "Situace k prohlédnutí: {{count}}",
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
  "publication.overlapHint":
    "Ve zvoleném období už platí jiný rozvrh. Kontrola proto může hlásit i kolize mezi oběma variantami. Pro jeho výměnu použijte „Nahradit zveřejněný rozvrh“ a zkontrolujte návaznost existujících hodin. Je-li období chybně zadané, opravte platnost návrhu. Původní rozvrh nemažte.",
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
  "compare.added": "Přidané hodiny: {{count}}",
  "compare.removed": "Odebrané hodiny: {{count}}",
  "compare.changed": "Změněné hodiny: {{count}}",
  "compare.noChanges": "V tomto výběru nejsou změny umístění.",
  "compare.absent": "Hodina není ve variantě",
  "compare.approximate": "Orientační spárování",
  "compare.matchingHint":
    "Hodiny stejného úvazku a týdne párujeme nejprve podle času. Více opakovaných hodin bez společné identity je spárováno orientačně. Jde o porovnání aktuálních dat, nikoli historický audit změn úvazků.",
  "compare.type": "Změna",
} as const;
export const versionEn = {
  "replacement.open": "Replace published timetable",
  "replacement.hint":
    "Publish the new timetable and update the previous validity together. Journal entries and attendance are preserved.",
  "replacement.original": "Previous timetable",
  "replacement.new": "New timetable",
  "replacement.empty": "No published timetable overlaps this period.",
  "replacement.mapping": "Existing lesson continuity",
  "replacement.mappingHint":
    "Map ambiguous lessons to the new timetable, or retain them as retired lessons with their original history.",
  "replacement.transfers": "Transferred lesson occurrences",
  "replacement.retirements": "Lessons retained in history",
  "replacement.targetLesson": "New lesson",
  "replacement.targetDate": "New lesson date",
  "replacement.choose": "Choose continuity",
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

  "review.preferenceCount": "Preferences ({{count}})",
  "review.repeatedFinding": "Repetitions during the teaching period: {{count}}",
  "review.findingUnits":
    "Findings are grouped by problem. The same lesson may appear under several rules; repetitions in later weeks are shown with each finding.",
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
  "publication.findingCount": "Situations to review: {{count}}",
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
  "publication.overlapHint":
    "Another published timetable already covers this period. Checks may therefore report conflicts between the two versions. Use “Replace published timetable” and review the continuity of existing lessons. If the dates were entered incorrectly, correct the draft validity. Do not delete the original timetable.",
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
  "compare.added": "Added lessons: {{count}}",
  "compare.removed": "Removed lessons: {{count}}",
  "compare.changed": "Changed lessons: {{count}}",
  "compare.noChanges": "No placement changes in this selection.",
  "compare.absent": "Lesson absent from version",
  "compare.approximate": "Approximate pairing",
  "compare.matchingHint":
    "Lessons of the same assignment and cycle week are matched by time first. Repeated lessons without a shared identity are paired approximately. This compares current data, not a historical audit of assignment changes.",
  "compare.type": "Change",
} satisfies MessageShape<typeof versionCs>;
