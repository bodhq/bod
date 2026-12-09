import type { MessageShape } from "@bod/core";
export const generationCs = {
  "generator.resultChanged":
    "Generátor mezitím uložil jiný návrh. Obnovte náhled a před převzetím jej zkontrolujte.",
  "generator.previewLoading": "Načítám úplný náhled návrhu…",
  "generator.previewStale":
    "Podklady se od tohoto sestavení změnily. Náhled porovnává původní vstupy s uloženým návrhem; převzetí znovu ověří server.",
  "generator.refreshPreview": "Načíst aktuální návrh",
  "generator.quality.soft_penalty": "Celková penalizace",
  "generator.quality.gap_penalty": "Penalizace oken",
  "generator.quality.late_end_penalty": "Penalizace pozdních konců",
  "generator.beforeAfter": "{{before}} → {{after}}",
  "generator.qualityHint":
    "Původní stav a návrh podle stejných pravidel za celé období varianty. Nižší penalizace je lepší; nula sama nepotvrzuje splnění povinných podmínek.",
  "generator.previewView": "Prohlížení návrhu",
  "generator.previewTimetable": "Rozvrh",
  "generator.previewChanges": "Změny ({{count}})",
  "generator.previewSide": "Zobrazené rozmístění",
  "generator.original": "Původní",
  "generator.proposal": "Návrh",
  "generator.allTeachers": "Všichni učitelé",
  "generator.identityHint":
    "Přesuny jsou spárované podle identity hodiny. Nové identity jsou uvedené jako přidané nebo odebrané hodiny.",
  "generator.notPlaced": "Neumístěno",
  "generator.changeTerm": "{{day}}, {{position}}. hodina, {{time}}, {{room}}",
  "generator.change.added": "Přidaná hodina",
  "generator.change.removed": "Odebraná hodina",
  "generator.change.changed": "Změněná hodina",
  "generator.continueReview": "Pokračovat ke kontrole a zveřejnění",
  "generator.lessonTime": "Čas výuky",

  "generator.reviewResult": "Kontrola návrhu",
  "generator.placedLabel": "Rozmístěné hodiny",
  "generator.placedValue": "{{placed}} z {{required}}",
  "generator.preferenceScore": "Penalizace preferencí",
  "generator.verificationLabel": "Rozsah ověření",
  "generator.verifiedResult": "Bez neověřených údajů podle kontroly",

  "generator.activeTitle": "Probíhající sestavení",
  "generator.alreadyActive":
    "Tato varianta už má spuštěné sestavení. Otevřete jeho průběh; další běh teď není potřeba.",
  "generator.openActive": "Otevřít probíhající sestavení",
  "generator.queuedHint": "Běh čeká na dokončení jiného výpočtu. Hledání zatím nezačalo.",
  "generator.finish": "Dokončit a zkontrolovat návrh",
  "generator.historyTitle": "Historie sestavování",
  "generator.assignments": "Úvazky včetně propojených hodin",
  "generator.rulesTitle": "Pravidla sestavení",
  "generator.rulesHint":
    "Použijí se uložená pravidla této varianty včetně oběda, oken a rozložení předmětů. Zamčené hodiny zůstanou na místě.",
  "generator.editRules": "Upravit pravidla",
  "generator.searchHint":
    "Sestavování nemá časový limit. Po nalezení celého návrhu pokračuje v jeho vylepšování; běh můžete zastavit a uložený návrh potom převzít.",
  "generator.optimizing": "Všechny hodiny rozmístěné, vylepšujeme návrh",
  "generator.improvingHint":
    "Všechny hodiny jsou rozmístěné a návrh je uložený. Generátor dále zlepšuje preference. Před převzetím projděte výsledek kontroly.",
  "generator.error.workload":
    "Některým úvazkům chybí počet hodin v týdnu. Doplňte jejich dotace v podkladech.",
  "generator.error.block":
    "Souběžné hodiny mají neslučitelné dotace, délky nebo vazby. Zkontrolujte propojené úvazky v podkladech.",
  "generator.error.calendar":
    "Kalendář plánu nepokrývá celé období rozvrhu. V podkladech otevřete kalendář a vytvořte týdny z cyklu.",
  "generator.error.bells":
    "Vybrané zvonění neobsahuje vyučovací hodiny. Doplňte je v podkladech rozvrhu.",
  "generator.error.setup": "Plánu chybí úvazky nebo typy týdnů. Doplňte je v podkladech rozvrhu.",
  "generator.error.period":
    "Období rozvrhu nespadá do školního roku nebo má nesprávné pořadí dat. Upravte platnost varianty.",
  "generator.error.limits":
    "Vybraná část překračuje možnosti generátoru. Zmenšete výběr úvazků nebo počet typů týdnů.",
  "generator.error.teacher":
    "Některý úvazek nemá platného vyučujícího. Zkontrolujte přiřazení učitelů.",
  "generator.error.assignment":
    "Výběr obsahuje úvazek mimo tento plán. Otevřete sestavení znovu a vyberte aktuální výuku.",
  "generator.loadingLimits": "Načítám možnosti sestavení…",
  "generator.invalidLimits": "Zkontrolujte podklady a rozsah sestavení.",
  "generator.selectionLimit":
    "Výběr obsahuje {{count}} úvazků včetně souběhů. Limit je {{max}}; vyberte menší část výuky.",
  "generator.nodeLimitHint":
    "Sestavování dosáhlo limitu prohledaných možností. Můžete upravit podklady nebo zvýšit limit v pokročilém nastavení.",
  "generator.confirmWarnings": "Převzetí vyžaduje potvrzení těchto upozornění:",
  "generator.blockedChanged":
    "Podklady se od sestavení změnily. Spusťte nové sestavení nad aktuálním návrhem.",
  "generator.blockedRun": "Tento běh nemá úspěšně dokončený výsledek k převzetí.",
  "generator.blockedInvalid":
    "Aktuální kontrola nedovoluje výsledek převzít. Opravte uvedené kolize nebo podklady a spusťte nové sestavení.",
  "generator.filteredHint":
    "Souběžné a navazující hodiny zůstávají propojené. Před uložením si prohlédnete celý výsledek.",
  "generator.lockedInputs":
    "Podklady tohoto plánu už nelze měnit. Pro jejich doplnění vytvořte upravitelnou kopii; zveřejněný rozvrh zůstane zachovaný.",
  "generator.acceptLimitedHint":
    "Některé údaje nejsou ověřené. Před potvrzením projděte uvedená upozornění. Server při uložení znovu zkontroluje tvrdé kolize a aktuálnost podkladů. Výsledek se uloží do této varianty, ale nezveřejní.",
  "generator.limitedVerification": "Některé údaje nejsou ověřené",
  "generator.reviewWarnings":
    "Před použitím projděte upozornění níže. Neověřený údaj není potvrzením správnosti.",
  "generator.partialResult":
    "Návrh neobsahuje všechny požadované hodiny. Nelze jej převzít jako dokončené sestavení.",
  "generator.placementProgress": "Rozmístěno {{placed}} z {{required}} hodin.",
  "generator.inputsTitle": "Nejdřív doplňte podklady",
  "generator.inputsHint":
    "Tyto chybějící údaje lze poznat z načteného návrhu. Další pravidla a kolize ověřuje server.",
  "generator.input.cycle": "Chybí typy týdnů výuky",
  "generator.input.assignments": "Chybí úvazky výuky",
  "generator.input.slots": "Chybí hodiny zvonění",
  "generator.input.loads": "Chybí dotace výuky",
  "generator.input.excess": "Umístěno více hodin, než určuje dotace",
  "generator.fixInputs": "Doplnit podklady",
  "generator.inputsUnavailable": "Doplnění podkladů otevřete z přípravy rozvrhu.",
  "generator.simpleHint":
    "Nejdřív připravíme rozmístění hodin. Prohlédnete si výsledek a teprve potom rozhodnete, zda jej použít.",
  "generator.advanced": "Pokročilé nastavení",
  "generator.diagnostics": "Podrobnosti pro správce",
  "generator.new": "Nové sestavení",
  "generator.runningHint":
    "Sestavování pokračuje i po zavření tohoto okna. Výsledek najdete znovu zde.",
  "generator.failedTitle": "Rozvrh se nepodařilo sestavit",
  "generator.error.solver_failure":
    "Generátor narazil na vnitřní chybu serveru. Rozvrh se nezměnil. Je potřeba oprava generátoru od správce systému.",
  "generator.error.invalid_inputs":
    "Generátor nemohl použít zadané podklady. Zkontrolujte úvazky, dotace, skupiny a kalendář výuky.",
  "generator.error.worker_stopped":
    "Server přerušil sestavování. Po obnovení služby lze pokračovat novým pokusem.",
  "generator.error.unknown":
    "Sestavování skončilo chybou. Rozvrh se nezměnil. Předejte správci identifikátor běhu z podrobností.",
  "generator.checkInputs": "Zkontrolovat podklady",
  "generator.checkingInputs": "Kontrolujeme podklady…",
  "generator.readinessBlocked":
    "Analýza našla překážku, kvůli které nelze vybranou výuku sestavit. Nejdřív opravte tyto podklady.",
  "generator.readyHint": "Návrh je připravený. Ještě nebyl uložen do rozvrhu ani zveřejněn.",
  "generator.previewLessons": "Prohlédnout rozmístění hodin",
  "generator.finished": "Zpět k rozvrhu",
  "generator.runId": "Identifikátor běhu",
  "generator.failureCode": "Technický důvod",
  "generator.fillHint": "Doplní chybějící hodiny a zachová již umístěnou výuku.",
  "generator.improveHint": "Zkusí lépe rozmístit výuku podle nastavených pravidel a preferencí.",
  "generator.fullHint":
    "Navrhne rozmístění celé výuky znovu. Zamčené hodiny musí zůstat zachované.",
  "generator.infeasibleHint":
    "V prověřeném rozsahu se nepodařilo najít řešení. Zkontrolujte podklady a příliš omezující pravidla.",
  "generator.timedOutHint":
    "Sestavování dosáhlo časového limitu. Není tím prokázáno, že rozvrh nemá řešení.",
  "generator.cancelledHint": "Sestavování bylo zastaveno. Rozvrh se nezměnil.",
  "generator.alreadyApplied": "Výsledek byl převzat do této varianty.",
  "generator.open": "Sestavit automaticky",
  "generator.hint":
    "Generátor připraví návrh nad aktuálními podklady. Do rozvrhu se zapíše až po potvrzení. Pro bezpečné porovnání pracujte v kopii varianty.",
  "generator.mode": "Co má generátor udělat",
  "generator.fill": "Doplnit chybějící hodiny",
  "generator.improve": "Vylepšit rozmístění",
  "generator.full": "Sestavit znovu",
  "generator.time": "Časový limit v sekundách",
  "generator.nodes": "Limit prohledaných stavů",
  "generator.start": "Spustit sestavení",
  "generator.runs": "Předchozí běhy",
  "generator.result": "Výsledek sestavení",
  "generator.accept": "Použít v této variantě",
  "generator.acceptHint":
    "Výsledek nahradí uvedené hodiny této varianty. Zveřejnění je samostatná akce. Server znovu ověří revizi i kolize.",
  "generator.cancel": "Zastavit běh",
  "generator.restart": "Zkusit běh znovu",
  "generator.progress": "Větví hledání: {{count}}",
  "generator.cancelRequested": "Zastavení požadováno",
  "generator.empty": "Zatím nebyl spuštěn žádný běh.",
  "generator.queued": "Čeká na zpracování",
  "generator.running": "Probíhá sestavení",
  "generator.succeeded": "Výsledek připraven",
  "generator.infeasible": "Řešení se nepodařilo najít",
  "generator.timed_out": "Dosažen časový limit",
  "generator.cancelled": "Zastaveno",
  "generator.failed": "Běh skončil chybou",
  "generator.interrupted": "Běh přerušen",
  "generator.partial": "Výsledek není úplný nebo neprošel všemi kontrolami.",
  "generator.scope": "Rozsah výuky",
  "generator.all": "Celá varianta",
  "generator.selected": "Vybraný úvazek",
  "generator.penalty": "Penalizace výsledku: {{value}}",
  "generator.replacements": "Dotčené úvazky a týdny: {{count}}",
  "generator.reason": "Důvod ukončení: {{reason}}",
} as const;
export const generationEn = {
  "generator.resultChanged":
    "The generator saved a different proposal. Refresh the preview and review it before accepting.",
  "generator.previewLoading": "Loading the complete proposal preview…",
  "generator.previewStale":
    "Inputs have changed since this run. The preview compares original inputs with the saved proposal; the server validates acceptance again.",
  "generator.refreshPreview": "Load current proposal",
  "generator.quality.soft_penalty": "Total penalty",
  "generator.quality.gap_penalty": "Gap penalty",
  "generator.quality.late_end_penalty": "Late finish penalty",
  "generator.beforeAfter": "{{before}} → {{after}}",
  "generator.qualityHint":
    "Original and proposed timetables use the same rules over the full validity period. A lower penalty is better; zero alone does not confirm required constraints.",
  "generator.previewView": "Proposal view",
  "generator.previewTimetable": "Timetable",
  "generator.previewChanges": "Changes ({{count}})",
  "generator.previewSide": "Displayed arrangement",
  "generator.original": "Original",
  "generator.proposal": "Proposal",
  "generator.allTeachers": "All teachers",
  "generator.identityHint":
    "Moves are matched by lesson identity. New identities appear as added or removed lessons.",
  "generator.notPlaced": "Not placed",
  "generator.changeTerm": "{{day}}, period {{position}}, {{time}}, {{room}}",
  "generator.change.added": "Added lesson",
  "generator.change.removed": "Removed lesson",
  "generator.change.changed": "Changed lesson",
  "generator.continueReview": "Continue to validation and publication",
  "generator.lessonTime": "Lesson time",

  "generator.reviewResult": "Review proposal",
  "generator.placedLabel": "Placed periods",
  "generator.placedValue": "{{placed}} of {{required}}",
  "generator.preferenceScore": "Preference penalty",
  "generator.verificationLabel": "Verification coverage",
  "generator.verifiedResult": "No unverified inputs reported by validation",

  "generator.activeTitle": "Generation in progress",
  "generator.alreadyActive":
    "This version already has an active generation run. Open its progress instead of starting another run.",
  "generator.openActive": "Open active generation",
  "generator.queuedHint": "Waiting for another calculation to finish. Search has not started yet.",
  "generator.finish": "Finish and review proposal",
  "generator.historyTitle": "Generation history",
  "generator.assignments": "Assignments including linked lessons",
  "generator.rulesTitle": "Generation rules",
  "generator.rulesHint":
    "Uses this version’s saved rules, including lunch, gaps and subject distribution. Locked lessons stay in place.",
  "generator.editRules": "Edit rules",
  "generator.searchHint":
    "There is no time limit. After finding a complete proposal, the generator keeps improving it. You can stop the run and then accept the saved proposal.",
  "generator.optimizing": "All lessons placed, improving the proposal",
  "generator.improvingHint":
    "A valid proposal has been found and saved. Improving its quality. You can stop the run and accept the proposal.",
  "generator.error.workload":
    "Some assignments have no weekly lesson count. Complete their workloads in the inputs.",
  "generator.error.block":
    "Linked lessons have incompatible workloads, lengths or assignments. Check the linked teaching blocks.",
  "generator.error.calendar":
    "The plan calendar does not cover the full timetable period. Open the calendar in preparation and create weeks from the cycle.",
  "generator.error.bells":
    "The selected bell schedule has no lesson periods. Add them in timetable preparation.",
  "generator.error.setup":
    "The plan has no teaching assignments or cycle week types. Add them in timetable preparation.",
  "generator.error.period":
    "The timetable dates fall outside the school year or are in the wrong order. Adjust the version's validity dates.",
  "generator.error.limits":
    "The selection exceeds the generator's capabilities. Select fewer assignments or cycle week types.",
  "generator.error.teacher": "An assignment has no valid teacher. Check the assigned teachers.",
  "generator.error.assignment":
    "The selection contains an assignment outside this plan. Reopen generation and select current teaching.",
  "generator.loadingLimits": "Loading generation capabilities…",
  "generator.invalidLimits": "Check the inputs and generation scope.",
  "generator.selectionLimit":
    "The selection includes {{count}} assignments with linked blocks. The limit is {{max}}; select a smaller part of the timetable.",
  "generator.nodeLimitHint":
    "Generation reached the search node limit. Update the inputs or increase the limit in advanced settings.",
  "generator.confirmWarnings": "Accepting the result requires confirmation of these warnings:",
  "generator.blockedChanged":
    "The inputs have changed since generation. Start a new run using the current draft.",
  "generator.blockedRun": "This run has no successfully completed result to accept.",
  "generator.blockedInvalid":
    "The current validation prevents accepting this result. Resolve the listed conflicts or input issues and start a new run.",
  "generator.filteredHint":
    "Parallel and consecutive lessons stay linked. Review the entire result before applying it.",
  "generator.lockedInputs":
    "This plan’s inputs can no longer be edited. Create an editable copy to complete them; the published timetable is preserved.",
  "generator.acceptLimitedHint":
    "Some inputs are unverified. Review the warnings before confirming. The server rechecks hard conflicts and input freshness when saving. The result is applied to this version without publishing it.",
  "generator.limitedVerification": "Some inputs are unverified",
  "generator.reviewWarnings":
    "Review the warnings below before applying. An unverified value is not confirmation of correctness.",
  "generator.partialResult":
    "The proposal does not contain all requested lessons. It cannot be accepted as completed generation.",
  "generator.placementProgress": "Placed {{placed}} of {{required}} lessons.",
  "generator.inputsTitle": "Complete the inputs first",
  "generator.inputsHint":
    "These missing values are visible in the loaded draft. The server checks other rules and conflicts.",
  "generator.input.cycle": "Teaching week types are missing",
  "generator.input.assignments": "Teaching assignments are missing",
  "generator.input.slots": "Bell schedule periods are missing",
  "generator.input.loads": "Teaching workload is missing",
  "generator.input.excess": "More lessons are placed than the workload allows",
  "generator.fixInputs": "Complete inputs",
  "generator.inputsUnavailable": "Open timetable preparation to complete the inputs.",
  "generator.simpleHint":
    "First we prepare lesson placements. Review the result, then decide whether to apply it.",
  "generator.advanced": "Advanced settings",
  "generator.diagnostics": "Administrator details",
  "generator.new": "New generation",
  "generator.runningHint":
    "Generation continues after you close this window. Return here to see the result.",
  "generator.failedTitle": "The timetable could not be generated",
  "generator.error.solver_failure":
    "The generator encountered an internal server error. The timetable was not changed. A system administrator needs to repair the generator.",
  "generator.error.invalid_inputs":
    "The generator could not use these inputs. Check assignments, workloads, groups and the teaching calendar.",
  "generator.error.worker_stopped":
    "The server interrupted generation. Retry after the service is restored.",
  "generator.error.unknown":
    "Generation failed. The timetable was not changed. Give the administrator the run identifier from the details.",
  "generator.checkInputs": "Check inputs",
  "generator.checkingInputs": "Checking inputs…",
  "generator.readinessBlocked":
    "Analysis found a constraint that makes the selected teaching impossible to schedule. Correct these inputs first.",
  "generator.readyHint":
    "The proposal is ready. It has not been applied to the timetable or published.",
  "generator.previewLessons": "Review lesson placements",
  "generator.finished": "Back to timetable",
  "generator.runId": "Run identifier",
  "generator.failureCode": "Technical reason",
  "generator.fillHint": "Fill missing lessons while keeping existing placements.",
  "generator.improveHint": "Try better placements using the configured rules and preferences.",
  "generator.fullHint":
    "Propose new placements for all teaching. Locked lessons must remain unchanged.",
  "generator.infeasibleHint":
    "No solution was found within the searched scope. Check inputs and overly restrictive rules.",
  "generator.timedOutHint":
    "Generation reached the time limit. This does not prove that no solution exists.",
  "generator.cancelledHint": "Generation was stopped. The timetable was not changed.",
  "generator.alreadyApplied": "The result was applied to this version.",
  "generator.open": "Build automatically",
  "generator.hint":
    "The generator prepares a candidate from current inputs. It changes the timetable only after confirmation. Use a copy of the version to compare safely.",
  "generator.mode": "Generation goal",
  "generator.fill": "Fill missing lessons",
  "generator.improve": "Improve placements",
  "generator.full": "Rebuild timetable",
  "generator.time": "Time limit in seconds",
  "generator.nodes": "Search node limit",
  "generator.start": "Start generation",
  "generator.runs": "Previous runs",
  "generator.result": "Generation result",
  "generator.accept": "Apply to this version",
  "generator.acceptHint":
    "This result replaces the listed lessons in this version. Publication is a separate action. The server rechecks the revision and conflicts.",
  "generator.cancel": "Stop run",
  "generator.restart": "Retry run",
  "generator.progress": "Search branches: {{count}}",
  "generator.cancelRequested": "Stop requested",
  "generator.empty": "No generation runs yet.",
  "generator.queued": "Queued",
  "generator.running": "Generating",
  "generator.succeeded": "Result ready",
  "generator.infeasible": "No solution found",
  "generator.timed_out": "Time limit reached",
  "generator.cancelled": "Stopped",
  "generator.failed": "Run failed",
  "generator.interrupted": "Run interrupted",
  "generator.partial": "The result is incomplete or has not passed all checks.",
  "generator.scope": "Teaching scope",
  "generator.all": "Whole version",
  "generator.selected": "Selected assignment",
  "generator.penalty": "Result penalty: {{value}}",
  "generator.replacements": "Affected assignments and weeks: {{count}}",
  "generator.reason": "Termination reason: {{reason}}",
} satisfies MessageShape<typeof generationCs>;
