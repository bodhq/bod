import type { MessageShape } from "@bod/core";

export const cs = {
  "rollover.firstYear": "Začněte založením prvního školního roku. Poté vytvořte třídy a skupiny.",
  "rollover.needNext":
    "Pro přechod nejprve založte navazující školní rok. Převod tříd a žáků spustíte až poté.",
  "rollover.classesFor": "Třídy pro {{year}}",
  "rollover.checkGroups": "Zkontrolovat skupiny v roce {{year}}",
  "rollover.groupCheck": "Názvy a složení přenášených skupin",
  "rollover.groupHint":
    "U dělených a smíšených skupin může zůstat původní název. Porovnejte jej s očekávaným zařazením žáků. Skutečné složení ověřte po převodu.",
  "rollover.expectedClasses": "Očekávané třídy žáků",
  "rollover.groupSource": "Původní skupina",

  "rollover.groupNameOriginal": "Převzato z původní skupiny",
  "rollover.groupNameClass": "Podle cílové třídy",
  "rollover.groupNameExplicit": "Vlastní název",
  "rollover.groupTarget": "Název po převodu",
  "rollover.unconfirmed": "Ověřit po převodu",
  "rollover.classCount": "{{name}} ({{count}})",
  "rollover.forgetMissing": "Zapomenout nedostupný odkaz",
  "rollover.missingSavedHint":
    "Server uložený převod už nenalezl. Zapomenutí odkazu neruší ani nevrací případný zápis. Před novým převodem zkontrolujte cílový rok.",
  "rollover.savedYearUnavailable":
    "Výchozí nebo cílový školní rok už není dostupný. Uložený návrh nelze obnovit; začněte nový převod nad dostupnými roky.",
  "rollover.invalidVersionTitle": "Zdrojová varianta už není dostupná",
  "rollover.additionalTarget": "Další cílová třída ze {{source}}",
  "rollover.addTarget": "Rozdělit {{source}} do další třídy",
  "rollover.removeTarget": "Odebrat cílovou třídu {{name}}",
  "rollover.splitHint":
    "Další cílová třída je zpočátku prázdná. Žáky do ní přesuňte ve Výjimkách žáků. Kopie skupin a úvazků následují výchozí cíl původní třídy; výuku dalších tříd připravte po převodu.",
  "rollover.savedFound": "Uložený návrh převodu",
  "rollover.savedCompleted": "Předchozí převod už je dokončený",
  "rollover.savedCompletedHint":
    "Server potvrzuje dokončení. Otevřete výsledek; nový převod se neprovede.",
  "rollover.savedDraftHint":
    "Nastavení je uložené na serveru. Po obnovení projděte třídy a vytvořte čerstvý náhled před potvrzením.",
  "rollover.savedAttemptHint":
    "Potvrzení tohoto převodu už bylo odeslané. Ověřte jeho výsledek, nebo dokončete původní požadavek se stejnou identitou. Nevznikne další převod.",
  "rollover.savedAttemptUnavailable":
    "Výsledek zatím nelze bezpečně převzít ani původní požadavek dokončit. Obnovte jeho stav. Při změně podkladů nebo vypršení platnosti požádejte správce o kontrolu původního převodu.",
  "rollover.startFresh": "Začít bez uloženého návrhu",
  "rollover.openSavedResult": "Otevřít dokončený výsledek",
  "rollover.completeOriginal": "Dokončit původní převod",
  "rollover.restoreDraft": "Obnovit nastavení",
  "rollover.storageFailed":
    "Prohlížeč nepovolil uchování odkazu na převod. Nezavírejte jej, dokud není ověřený výsledek.",
  "rollover.copiedAssignments": "Zkopírované úvazky",
  "rollover.copiedRules": "Zkopírovaná pravidla",
  "rollover.verifyResult": "Ověřit výsledek převodu",
  "rollover.confirmationUncertain":
    "Odpověď serveru nedorazila. Převod mohl být dokončen. Ověřte uložený výsledek; zavření průvodce převod neruší.",
  "rollover.closeUnverified": "Zavřít průvodce",
  "rollover.preferenceTitle": "Pravidla rozvrhu pro nový rok",
  "rollover.preferenceHint":
    "Z každého plánu můžete převzít pravidla jedné varianty. Vznikne pracovní varianta bez rozmístěných hodin. Pravidla se přenesou beze změny nastavení; upozornění je potřeba posoudit.",
  "rollover.preferenceSource": "Pravidla z varianty: {{plan}}",
  "rollover.noRuleCopy": "Bez kopie pravidel",
  "rollover.noSourceVersions": "Ve výchozím roce nejsou varianty s pravidly k výběru",
  "rollover.clearRuleSources": "Vynechat pravidla všech variant",
  "rollover.invalidVersions":
    "Některá vybraná varianta již není dostupná. Vynechte pravidla všech variant a vyberte zdroje znovu.",
  "rollover.ruleSelectionChanged":
    "Výběr pravidel není ověřený. Obnovte náhled převodu tlačítkem dole.",
  "rollover.ruleCount": "Přenášená pravidla: {{count}}",
  "rollover.ruleWarnings": "Pravidla k posouzení: {{count}}",
  "rollover.findRules": "Najít pravidlo, variantu nebo učitele",
  "rollover.ruleWarningsOnly": "Pouze pravidla k posouzení",
  "rollover.preferenceTeacherWarning":
    "Pravidlo odkazuje na učitele, který již nesplňuje podmínky výuky. Opravte je v nové variantě před sestavením rozvrhu.",
  "rollover.preferenceRoomWarning":
    "Pravidlo odkazuje na nedostupnou učebnu. Před sestavením rozvrhu zkontrolujte výběr učebny v nové variantě.",
  "rollover.sourceHasNoRules": "Zvolená varianta nemá uložená pravidla k přenosu.",
  "rollover.rulesNotCopied": "Pravidla rozvrhu se nepřenesou. Můžete je nastavit v novém roce.",
  "rollover.otherRule": "Další pravidlo: {{code}}",
  "rollover.preferenceScopeMissing":
    "Některé pravidlo zvolené varianty odkazuje na vynechanou skupinu nebo úvazek. Upravte výběr úvazků, nebo vynechte pravidla této varianty a obnovte náhled.",
  "rollover.preferenceInvalid":
    "Vybraná varianta obsahuje pravidlo s neplatným nastavením. Opravte zdrojovou variantu, nebo vynechte její pravidla a obnovte náhled.",
  "rollover.workloadSelection": "Úvazky pro nový rok",
  "rollover.openPlans": "Odemčené plány",
  "rollover.lockedPlans": "Uzamčené plány",
  "rollover.sourcePlan": "Výchozí výukový plán",
  "rollover.allPlans": "Všechny plány",
  "rollover.unknownPlan": "Plán není dostupný",
  "rollover.workloadContextUnavailable":
    "Nelze načíst výukové plány, úvazky a varianty. Obnovte podklady a ověřte dostupnost modulu Rozvrh.",
  "rollover.workloadSelectionHint":
    "Vyberte úvazky k přenesení. Učitelé a dotace se nemění. Souběžné bloky vybírejte celé.",
  "rollover.workloadCount": "Vybrané úvazky: {{count}} z {{total}} dostupných",
  "rollover.selectionChanged":
    "Výběr se změnil. Dosavadní souhrn je neaktuální; obnovte náhled tlačítkem dole.",
  "rollover.findWorkload": "Najít předmět, skupinu nebo učitele",
  "rollover.selectMatches": "Vybrat výsledky hledání",
  "rollover.omitMatches": "Vynechat výsledky hledání",
  "rollover.selectBlock": "Vybrat celý blok",
  "rollover.omitBlock": "Vynechat celý blok",
  "rollover.incompleteBlock":
    "Výběr obsahuje pouze část souběžného bloku. Vyberte všechny jeho úvazky, nebo celý blok vynechte. Předchozí náhled se nezměnil.",
  "rollover.blockMember": "Součást neúplně vybraného bloku",
  "rollover.unknownSubject": "Předmět není dostupný",
  "rollover.unknownGroup": "Skupina není dostupná",
  "rollover.unknownWeek": "Týden není dostupný",
  "rollover.selectWorkload": "Přenést: {{subject}}, {{group}}, {{teacher}}, {{plan}}",
  "rollover.workloadPeriods": "{{week}}: {{count}} h",
  "rollover.groupNotCopied":
    "Nelze převzít, protože se nepřenáší výuková skupina. Ověřte převod tříd a skupin.",
  "rollover.noWorkloads": "Ve výchozím roce nejsou úvazky k přenesení",
  "rollover.refreshPreview": "Obnovit náhled převodu",
  "rollover.classOutcome": "Co se třídou v novém roce",
  "rollover.graduateClass": "Ukončit studium",
  "rollover.graduatingReview": "Ukončované třídy",
  "rollover.skipClass": "Vynechat",
  "rollover.graduateHint":
    "Žáci třídy budou zahrnuti do převodu jako absolventi bez nového zařazení. Nevznikne nová třída. Historie zůstane zachovaná.",
  "rollover.skipHint":
    "Třída ani její žáci se tohoto převodu nezúčastní. Vynechání nepotvrzuje ukončení studia a historii nemění.",
  "rollover.graduatingClasses": "Ukončované třídy: {{count}}",
  "rollover.skippedClasses": "Vynechané třídy: {{count}}",
  "rollover.invalidTarget": "Předchozí výběr již není dostupný, vyberte znovu",
  "rollover.blocked": "Převod zatím nelze potvrdit",
  "rollover.blockedHint": "Po opravě podkladů vytvořte nový náhled převodu.",
  "rollover.groupDestination":
    "Skupina potřebuje cílovou třídu. Zkontrolujte rozdělení tříd nebo vypněte kopírování skupin.",
  "rollover.reviewSources": "Zkontrolujte výběr tříd, navázané skupiny a úvazky.",
  "rollover.blockedAssignments": "Úvazky k opravě: {{count}}",
  "rollover.title": "Příprava nového školního roku",
  "rollover.intro":
    "Převeďte třídy a žáky z minulého roku. Nejdříve projdete návrh, teprve potom se změny uloží.",
  "rollover.open": "Připravit nový rok",
  "rollover.hint":
    "Původní rok a jeho historie zůstávají zachované. Potvrzením vzniknou nové třídy a zařazení žáků.",
  "rollover.stepYears": "Období",
  "rollover.stepClasses": "Převod tříd",
  "rollover.stepReview": "Kontrola",
  "rollover.sourceYear": "Z výchozího roku",
  "rollover.targetYear": "Do nového roku",
  "rollover.chooseTarget": "Vyberte nový rok",
  "rollover.noTarget": "Nejdříve založte nový školní rok",
  "rollover.noTargetHint":
    "Zavřete průvodce a přidejte navazující období v seznamu školních roků na této stránce.",
  "rollover.noClasses": "Ve výchozím roce nejsou žádné třídy",
  "rollover.options": "Co převést",
  "rollover.copyGroups": "Převést také výukové skupiny a jejich členství",
  "rollover.copyTeaching": "Zkopírovat výukové plány a úvazky se stejnými učiteli",
  "rollover.workloadHint":
    "Kopie úvazků je pouze podklad. Zkontrolujte dotace podle ŠVP a nového ročníku, odchody učitelů, skupiny, kalendář a pravidla. Publikovaný rozvrh se nepřenáší.",
  "rollover.mapping": "Nastavení převodu",
  "rollover.classes": "Třídy",
  "rollover.exceptions": "Výjimky žáků",
  "rollover.classHint":
    "U každé třídy zvolte postup, ukončení studia nebo vynechání. Názvy a ročníky postupujících tříd jsou návrh, který je potřeba ověřit.",
  "rollover.exceptionHint":
    "Běžně žák následuje svou třídu. Zde změňte jen přestupy, opakování ročníku nebo ukončení studia. Výběr obsahuje žáky zařazené na konci výchozího roku.",
  "rollover.selectedClasses": "Cílové třídy: {{count}}",
  "rollover.selectedStudents": "Žáci v převodu: {{count}}",
  "rollover.search": "Najít třídu nebo žáka",
  "rollover.includeClass": "Převést tuto třídu",
  "rollover.targetName": "Nový název třídy",
  "rollover.targetNameTooLong": "Zkraťte název třídy na nejvýše {{limit}} znaků.",
  "rollover.grade": "Nový ročník",
  "rollover.gradeValue": "{{grade}}. ročník",
  "rollover.unspecified": "Neuvedený",
  "rollover.teacher": "Třídní učitel",
  "rollover.noTeacher": "Bez třídního učitele",
  "rollover.unavailableTeacher": "Učitel není dostupný, vyberte jiného",
  "rollover.unavailableStudent": "Jméno žáka není dostupné",
  "rollover.destination": "Zařazení v novém roce",
  "rollover.followClass": "Podle převodu vlastní třídy",
  "rollover.graduate": "Bez zařazení, ukončené studium",
  "rollover.noMatches": "Výběru nic neodpovídá",
  "rollover.invalidClasses":
    "Zvolte postup pro každou třídu. Nové názvy postupujících tříd musí být vyplněné, jedinečné a nesmějí již existovat v cílovém roce.",
  "rollover.invalidDestination":
    "Zkontrolujte výjimky žáků. Cílová třída musí být mezi postupujícími třídami. Žáci ukončované třídy nemohou mít nové zařazení; pro opakování zvolte postup třídy a individuální výjimky.",
  "rollover.years": "Školní roky",
  "rollover.students": "Žáci",
  "rollover.groups": "Výukové skupiny",
  "rollover.plans": "Kopírované výukové plány",
  "rollover.expires": "Platnost náhledu do",
  "rollover.excluded": "Třídy bez převodu",
  "rollover.excludedHint":
    "Tyto třídy ani jejich žáci se do nového roku nepřevedou. Historie zůstává zachovaná.",
  "rollover.classReview": "Převod tříd ke kontrole",
  "rollover.sourceClass": "Výchozí třída",
  "rollover.studentReview": "Zařazení žáků ke kontrole",
  "rollover.student": "Žák",
  "rollover.loading": "Načítám podklady převodu…",
  "rollover.membershipWarning":
    "Po individuálních změnách ověřte členství a dělení výukových skupin v novém roce.",
  "rollover.unknownWarning":
    "Náhled obsahuje další upozornění. Před potvrzením ověřte podklady se správcem.",
  "rollover.finalHint":
    "Potvrzení vytvoří nové záznamy pro uvedený rok. Nepřepisuje historii a samo nezveřejní nový rozvrh.",
  "rollover.acknowledge":
    "Zkontroloval/a jsem převod tříd, zařazení žáků a rozsah kopírovaných podkladů.",
  "rollover.reviewRequired": "Nejdříve potvrďte kontrolu náhledu.",
  "rollover.expired":
    "Podklady se změnily nebo platnost náhledu skončila. Vraťte se k převodu tříd a vytvořte nový náhled. Rozepsané nastavení zůstalo zachované.",
  "rollover.incompleteGroups":
    "Některé úvazky odkazují na vynechané skupiny. Upravte výběr tříd, nebo se vraťte do období a vypněte kopii úvazků.",
  "rollover.sessionChanged": "Přihlášení se změnilo. Otevřete přípravu nového roku znovu.",
  "rollover.completed": "Nový rok je připravený",
  "rollover.graduated": "Žáci bez nového zařazení",
  "rollover.afterwards":
    "Pokračujte kontrolou nových tříd, členství ve skupinách a podkladů rozvrhu. Přijímané žáky přidejte importem nebo rozdělením do tříd.",
  "rollover.next": "Pokračovat k třídám",
  "rollover.preview": "Zkontrolovat převod",
  "rollover.confirm": "Potvrdit převod do nového roku",
  "rollover.done": "Hotovo",
} as const;

export const en = {
  "rollover.firstYear": "Start by adding your first school year, then create classes and groups.",
  "rollover.needNext": "Add the following school year first, then transfer classes and students.",
  "rollover.classesFor": "Classes for {{year}}",
  "rollover.checkGroups": "Review groups in {{year}}",
  "rollover.groupCheck": "Names and membership of transferred groups",
  "rollover.groupHint":
    "Split and mixed groups may keep their original names. Compare the names with expected enrolments. Verify actual membership after the transfer.",
  "rollover.expectedClasses": "Expected classes of students",
  "rollover.groupSource": "Original group",

  "rollover.groupNameOriginal": "Kept from the original group",
  "rollover.groupNameClass": "Based on the target class",
  "rollover.groupNameExplicit": "Custom name",
  "rollover.groupTarget": "Name after transfer",
  "rollover.unconfirmed": "Check after transfer",
  "rollover.classCount": "{{name}} ({{count}})",
  "rollover.forgetMissing": "Forget unavailable reference",
  "rollover.missingSavedHint":
    "The server could not find this transfer. Forgetting the reference does not cancel or undo any changes. Check the target year before starting a new transfer.",
  "rollover.savedYearUnavailable":
    "The source or target school year is no longer available. This proposal cannot be restored; start a new transfer using available years.",
  "rollover.invalidVersionTitle": "The source version is no longer available",
  "rollover.additionalTarget": "Additional target class from {{source}}",
  "rollover.addTarget": "Split {{source}} into another class",
  "rollover.removeTarget": "Remove target class {{name}}",
  "rollover.splitHint":
    "An additional target class starts empty. Assign students through Student exceptions. Copied groups and teaching assignments follow the original class default target; prepare teaching for additional classes after the transfer.",
  "rollover.savedFound": "Saved transfer proposal",
  "rollover.savedCompleted": "The previous transfer has completed",
  "rollover.savedCompletedHint":
    "The server confirms completion. Open the saved result; no new transfer will run.",
  "rollover.savedDraftHint":
    "The settings are saved on the server. After restoring, review the class transitions and create a fresh preview before confirming.",
  "rollover.savedAttemptHint":
    "Confirmation has already been sent for this transfer. Check its result or complete the original request using the same identity. This will not create another transfer.",
  "rollover.savedAttemptUnavailable":
    "The result cannot safely be recovered or the original request completed yet. Refresh its status. If the records changed or the preview expired, ask an administrator to inspect the original transfer.",
  "rollover.startFresh": "Start without the saved proposal",
  "rollover.openSavedResult": "Open completed result",
  "rollover.completeOriginal": "Complete original transfer",
  "rollover.restoreDraft": "Restore settings",
  "rollover.storageFailed":
    "The browser did not allow saving the transfer reference. Keep this guide open until its result is verified.",
  "rollover.copiedAssignments": "Copied assignments",
  "rollover.copiedRules": "Copied rules",
  "rollover.verifyResult": "Check transfer result",
  "rollover.confirmationUncertain":
    "The server response did not arrive. The transfer may have completed. Check the saved result; closing this guide does not cancel the transfer.",
  "rollover.closeUnverified": "Close guide",
  "rollover.preferenceTitle": "Timetable rules for the new year",
  "rollover.preferenceHint":
    "Copy rules from one version per plan. A draft version is created without placed lessons. Rule settings are copied unchanged; review any warnings.",
  "rollover.preferenceSource": "Rule source version: {{plan}}",
  "rollover.noRuleCopy": "Do not copy rules",
  "rollover.noSourceVersions": "The source year has no timetable versions to choose from",
  "rollover.clearRuleSources": "Omit rules from all versions",
  "rollover.invalidVersions":
    "A selected version is no longer available. Omit rules from all versions and select the sources again.",
  "rollover.ruleSelectionChanged":
    "The rule selection has not been checked. Refresh the transfer preview using the button below.",
  "rollover.ruleCount": "Rules to copy: {{count}}",
  "rollover.ruleWarnings": "Rules requiring review: {{count}}",
  "rollover.findRules": "Find a rule, version or teacher",
  "rollover.ruleWarningsOnly": "Only rules requiring review",
  "rollover.preferenceTeacherWarning":
    "This rule references a teacher who no longer meets teaching requirements. Correct it in the new version before building the timetable.",
  "rollover.preferenceRoomWarning":
    "This rule references an unavailable room. Review the room selection in the new version before building the timetable.",
  "rollover.sourceHasNoRules": "The selected version has no saved rules to transfer.",
  "rollover.rulesNotCopied":
    "Timetable rules will not be copied. You can configure them in the new year.",
  "rollover.otherRule": "Additional rule: {{code}}",
  "rollover.preferenceScopeMissing":
    "A rule in the selected version references an omitted group or assignment. Change the assignment selection or omit rules from this version, then refresh the preview.",
  "rollover.preferenceInvalid":
    "The selected version contains a rule with invalid settings. Correct the source version or omit its rules, then refresh the preview.",
  "rollover.workloadSelection": "Teaching assignments for the new year",
  "rollover.openPlans": "Unlocked plans",
  "rollover.lockedPlans": "Locked plans",
  "rollover.sourcePlan": "Source teaching plan",
  "rollover.allPlans": "All plans",
  "rollover.unknownPlan": "Plan unavailable",
  "rollover.workloadContextUnavailable":
    "Cannot load teaching plans, assignments and versions. Reload the records and check the Timetable module is available.",
  "rollover.workloadSelectionHint":
    "Select assignments to copy. Teachers and hours stay the same. Select simultaneous teaching blocks in full.",
  "rollover.workloadCount": "Selected assignments: {{count}} of {{total}} available",
  "rollover.selectionChanged":
    "The selection changed. The current summary is out of date; refresh the preview using the button below.",
  "rollover.findWorkload": "Find a subject, group or teacher",
  "rollover.selectMatches": "Select search results",
  "rollover.omitMatches": "Omit search results",
  "rollover.selectBlock": "Select the whole block",
  "rollover.omitBlock": "Omit the whole block",
  "rollover.incompleteBlock":
    "The selection contains only part of a simultaneous teaching block. Select all its assignments or omit the whole block. The previous preview is unchanged.",
  "rollover.blockMember": "Part of an incompletely selected block",
  "rollover.unknownSubject": "Subject unavailable",
  "rollover.unknownGroup": "Group unavailable",
  "rollover.unknownWeek": "Week unavailable",
  "rollover.selectWorkload": "Copy: {{subject}}, {{group}}, {{teacher}}, {{plan}}",
  "rollover.workloadPeriods": "{{week}}: {{count}} h",
  "rollover.groupNotCopied":
    "Cannot copy this assignment because its group is not transferred. Review class and group transitions.",
  "rollover.noWorkloads": "The source year has no teaching assignments to transfer",
  "rollover.refreshPreview": "Refresh transfer preview",
  "rollover.classOutcome": "Class outcome in the new year",
  "rollover.graduateClass": "Complete studies",
  "rollover.graduatingReview": "Classes completing studies",
  "rollover.skipClass": "Skip",
  "rollover.graduateHint":
    "These students are included as graduates without a new enrollment. No new class is created. History is preserved.",
  "rollover.skipHint":
    "Neither this class nor its students take part in this transfer. Skipping does not confirm completed studies or change history.",
  "rollover.graduatingClasses": "Classes completing studies: {{count}}",
  "rollover.skippedClasses": "Skipped classes: {{count}}",
  "rollover.invalidTarget": "The previous selection is unavailable, choose again",
  "rollover.blocked": "This transfer cannot be confirmed yet",
  "rollover.blockedHint": "Create a new preview after correcting the source records.",
  "rollover.groupDestination":
    "The group needs a destination class. Check the class split or turn off group copying.",
  "rollover.reviewSources": "Check the selected classes, linked groups and teaching assignments.",
  "rollover.blockedAssignments": "Assignments to correct: {{count}}",
  "rollover.title": "Prepare a new school year",
  "rollover.intro":
    "Transfer classes and students from the previous year. Review the proposal before saving any changes.",
  "rollover.open": "Prepare new year",
  "rollover.hint":
    "The original year and its history are preserved. Confirmation creates new classes and student enrollments.",
  "rollover.stepYears": "School years",
  "rollover.stepClasses": "Class transitions",
  "rollover.stepReview": "Review",
  "rollover.sourceYear": "From school year",
  "rollover.targetYear": "To new school year",
  "rollover.chooseTarget": "Choose the new year",
  "rollover.noTarget": "Create the new school year first",
  "rollover.noTargetHint":
    "Close this guide and add a subsequent period to the school year list on this page.",
  "rollover.noClasses": "The source year has no classes",
  "rollover.options": "What to transfer",
  "rollover.copyGroups": "Transfer teaching groups and their memberships",
  "rollover.copyTeaching": "Copy teaching plans and assignments with the same teachers",
  "rollover.workloadHint":
    "Copied assignments are a starting point. Review curriculum hours for the new grade, departing teachers, groups, calendar and rules. Published timetables are not transferred.",
  "rollover.mapping": "Transfer settings",
  "rollover.classes": "Classes",
  "rollover.exceptions": "Student exceptions",
  "rollover.classHint":
    "Choose whether each class advances, completes studies or is skipped. Review the suggested names and grades of advancing classes.",
  "rollover.exceptionHint":
    "Students normally follow their class. Change only transfers, repeated grades or completed studies here. Students enrolled at the end of the source year are included.",
  "rollover.selectedClasses": "Target classes: {{count}}",
  "rollover.selectedStudents": "Students in transfer: {{count}}",
  "rollover.search": "Find a class or student",
  "rollover.includeClass": "Transfer this class",
  "rollover.targetName": "New class name",
  "rollover.targetNameTooLong": "Shorten the class name to {{limit}} characters or fewer.",
  "rollover.grade": "New grade",
  "rollover.gradeValue": "Grade {{grade}}",
  "rollover.unspecified": "Unspecified",
  "rollover.teacher": "Class teacher",
  "rollover.noTeacher": "No class teacher",
  "rollover.unavailableTeacher": "Teacher unavailable, select another",
  "rollover.unavailableStudent": "Student name unavailable",
  "rollover.destination": "Enrollment in the new year",
  "rollover.followClass": "Follow own class transition",
  "rollover.graduate": "No enrollment, studies completed",
  "rollover.noMatches": "No matching results",
  "rollover.invalidClasses":
    "Choose an outcome for each class. New names of advancing classes must be nonempty, unique and not already present in the target year.",
  "rollover.invalidDestination":
    "Check student exceptions. Destinations must be advancing classes. Students in a class completing studies cannot receive a new enrollment; use an advancing class and individual exceptions for repeated grades.",
  "rollover.years": "School years",
  "rollover.students": "Students",
  "rollover.groups": "Teaching groups",
  "rollover.plans": "Copied teaching plans",
  "rollover.expires": "Preview valid until",
  "rollover.excluded": "Classes excluded from transfer",
  "rollover.excludedHint":
    "These classes and their students will not transfer to the new year. Their history is preserved.",
  "rollover.classReview": "Review class transitions",
  "rollover.sourceClass": "Source class",
  "rollover.studentReview": "Review student enrollments",
  "rollover.student": "Student",
  "rollover.loading": "Loading transfer records…",
  "rollover.membershipWarning":
    "After individual changes, review group memberships and divisions in the new year.",
  "rollover.unknownWarning":
    "The preview contains an additional warning. Review the records with an administrator before confirming.",
  "rollover.finalHint":
    "Confirmation creates new records for this year. It does not overwrite history or publish a timetable.",
  "rollover.acknowledge":
    "I reviewed class transitions, student destinations and the records to be copied.",
  "rollover.reviewRequired": "Confirm that you reviewed the preview first.",
  "rollover.expired":
    "The records changed or the preview expired. Return to class transitions and create a fresh preview. Your draft has been preserved.",
  "rollover.incompleteGroups":
    "Some assignments reference excluded groups. Change the class selection or return to school years and turn off assignment copying.",
  "rollover.sessionChanged": "Your session changed. Open the school year preparation again.",
  "rollover.completed": "The new year is prepared",
  "rollover.graduated": "Students without new enrollment",
  "rollover.afterwards":
    "Review the new classes, group memberships and timetable inputs. Add incoming students through import or class enrollment.",
  "rollover.next": "Continue to classes",
  "rollover.preview": "Review transfer",
  "rollover.confirm": "Confirm transfer to the new year",
  "rollover.done": "Done",
} satisfies MessageShape<typeof cs>;
