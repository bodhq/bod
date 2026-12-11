export const rolloverCs = {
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
    "Názvy a ročníky jsou návrh. Ověřte je u každé třídy. Končící třídu můžete vynechat; její žáci se tím do nového roku nezařadí.",
  "rollover.exceptionHint":
    "Běžně žák následuje svou třídu. Zde změňte jen přestupy, opakování ročníku nebo ukončení studia. Výběr obsahuje žáky zařazené na konci výchozího roku.",
  "rollover.selectedClasses": "Převáděné třídy: {{count}}",
  "rollover.selectedStudents": "Žáci v převodu: {{count}}",
  "rollover.search": "Najít třídu nebo žáka",
  "rollover.includeClass": "Převést tuto třídu",
  "rollover.targetName": "Nový název třídy",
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
    "Vyberte alespoň jednu třídu. Nové názvy musí být vyplněné, jedinečné a nesmějí již existovat v cílovém roce.",
  "rollover.invalidDestination":
    "Zkontrolujte výjimky žáků. Cílová třída musí být mezi převáděnými třídami.",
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
};

export const rolloverEn: { [K in keyof typeof rolloverCs]: string } = {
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
    "Names and grades are suggestions. Review every class. Excluding a final-year class leaves its students without enrollment in the new year.",
  "rollover.exceptionHint":
    "Students normally follow their class. Change only transfers, repeated grades or completed studies here. Students enrolled at the end of the source year are included.",
  "rollover.selectedClasses": "Classes to transfer: {{count}}",
  "rollover.selectedStudents": "Students in transfer: {{count}}",
  "rollover.search": "Find a class or student",
  "rollover.includeClass": "Transfer this class",
  "rollover.targetName": "New class name",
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
    "Select at least one class. New names must be nonempty, unique and not already present in the target year.",
  "rollover.invalidDestination":
    "Check student exceptions. The destination must be one of the classes being transferred.",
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
};
