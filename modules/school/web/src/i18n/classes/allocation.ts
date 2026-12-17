import type { MessageShape } from "@bod/core";

export const cs = {
  "allocation.choose": "Kam chcete žáky zařadit?",
  "allocation.existing": "Do existující třídy",
  "allocation.existingHint": "Vyberte jednu již vytvořenou třídu a zařaďte do ní žáky bez třídy.",
  "allocation.new": "Rozdělit do nových tříd",
  "allocation.newHint":
    "Připravte nové třídy, jejich kapacity a pravidla. Server navrhne rozdělení žáků před společným uložením.",
  "allocation.title": "Nové třídy a rozdělení žáků",
  "allocation.classesStep": "Nové třídy",
  "allocation.studentsStep": "Výběr žáků",
  "allocation.reviewStep": "Kontrola návrhu",
  "allocation.period": "Zařazení od",
  "allocation.className": "Název třídy",
  "allocation.grade": "Ročník",
  "allocation.capacity": "Nejvyšší počet žáků v návrhu",
  "allocation.teacher": "Třídní učitel",
  "allocation.addClass": "Přidat další třídu",
  "allocation.removeClass": "Odebrat třídu",
  "allocation.unnamed": "Nová třída",
  "allocation.classesHint":
    "Vzniknou nové třídy ve vybraném školním roce. Názvy musí být jedinečné, kapacitu můžete určit každé třídě zvlášť.",
  "allocation.limits": "Jeden návrh může obsahovat nejvýše 100 tříd a 500 žáků.",
  "allocation.next": "Pokračovat k žákům",
  "allocation.search": "Najít nezařazeného žáka",
  "allocation.selectAll": "Vybrat všechny odpovídající žáky",
  "allocation.selected": "Vybraní žáci: {{count}}",
  "allocation.student": "Žák",
  "allocation.destination": "Určená třída",
  "allocation.destinationFor": "Určená třída pro {{name}}",
  "allocation.automatic": "Nechat rozdělit automaticky",
  "allocation.rules": "Možnosti zařazení",
  "allocation.rulesFor": "Možnosti zařazení pro {{name}}",
  "allocation.allowed": "Povolené třídy",
  "allocation.allClasses": "Všechny připravené třídy",
  "allocation.selectedClasses": "Jen vybrané třídy",
  "allocation.rulesHint":
    "Pevné zařazení má přednost. Automatický návrh použije pouze povolené třídy a jejich kapacity.",
  "allocation.rulesBack": "Zpět na výběr žáků",
  "allocation.empty": "K tomuto dni nejsou k dispozici nezařazení žáci",
  "allocation.studentHint":
    "Nabízíme žáky bez třídy k zadanému dni. Náhled ověří také případná budoucí zařazení.",
  "allocation.preview": "Navrhnout rozdělení",
  "allocation.classSummary": "Navržené třídy",
  "allocation.assigned": "Navržení žáci",
  "allocation.used": "{{count}} z {{capacity}} míst",
  "allocation.reviewHint":
    "Návrh ještě nic neuložil. Zkontrolujte třídy i konkrétní žáky; při potvrzení se třídy a všechna zařazení uloží společně.",
  "allocation.assignment": "Způsob zařazení",
  "allocation.manual": "Určená třída",
  "allocation.auto": "Automatický návrh",
  "allocation.unassigned": "Bez návrhu třídy",
  "allocation.confirm": "Vytvořit třídy a zařadit žáky",
  "allocation.blocked": "Návrh obsahuje konflikty. Opravte zadání a vytvořte nový náhled.",
  "allocation.done": "Třídy i zařazení žáků jsou uložené",
  "allocation.createdCount": "Vytvořené třídy: {{count}}",
  "allocation.enrolledCount": "Zařazení žáci: {{count}}",
  "allocation.openClass": "Otevřít třídu",
  "allocation.close": "Dokončit",
  "allocation.sessionChanged": "Přihlášení se změnilo. Otevřete rozdělení znovu.",
  "allocation.stale": "Podklady se změnily. Vraťte se k zadání a nechte vytvořit nový náhled.",
  "allocation.invalid":
    "Rozdělení nelze uložit. Zkontrolujte školní rok, datum, třídy a konflikty v náhledu.",
  "allocation.conflict.class_name_exists": "Třída s tímto názvem již ve školním roce existuje.",
  "allocation.conflict.teacher_missing_or_inactive":
    "Třídní učitel není dostupný nebo je neaktivní.",
  "allocation.conflict.teacher_role_missing": "Vybraný účet nemá roli učitele.",
  "allocation.conflict.student_missing_or_inactive": "Žák není dostupný nebo je neaktivní.",
  "allocation.conflict.student_role_missing": "Účet nemá roli žáka.",
  "allocation.conflict.existing_enrollment_overlap":
    "Žák už má současné nebo budoucí zařazení, které se překrývá.",
  "allocation.conflict.invalid_allowed_class_keys":
    "Povolené třídy nejsou platné. Znovu je vyberte.",
  "allocation.conflict.invalid_selected_class_key":
    "Určená třída není dostupná nebo není mezi povolenými.",
  "allocation.conflict.selected_class_capacity_exceeded": "Určená třída nemá dostatečnou kapacitu.",
  "allocation.conflict.allocation_unassigned":
    "Pro žáka se nepodařilo najít povolenou třídu s volnou kapacitou.",
  "allocation.conflict.unknown": "Návrh vyžaduje kontrolu tohoto záznamu.",
} as const;

export const en = {
  "allocation.choose": "Where should the students be enrolled?",
  "allocation.existing": "An existing class",
  "allocation.existingHint": "Choose an existing class and enroll students who do not have one.",
  "allocation.new": "Distribute into new classes",
  "allocation.newHint":
    "Prepare new classes, capacities and rules. Review the server's allocation before saving everything together.",
  "allocation.title": "New classes and student allocation",
  "allocation.classesStep": "New classes",
  "allocation.studentsStep": "Select students",
  "allocation.reviewStep": "Review allocation",
  "allocation.period": "Enrolled from",
  "allocation.className": "Class name",
  "allocation.grade": "Grade level",
  "allocation.capacity": "Maximum students in proposal",
  "allocation.teacher": "Class teacher",
  "allocation.addClass": "Add another class",
  "allocation.removeClass": "Remove class",
  "allocation.unnamed": "New class",
  "allocation.classesHint":
    "New classes will be created in the selected school year. Use unique names and set each class capacity.",
  "allocation.limits": "One allocation supports up to 100 classes and 500 students.",
  "allocation.next": "Continue to students",
  "allocation.search": "Find an unassigned student",
  "allocation.selectAll": "Select all matching students",
  "allocation.selected": "Selected students: {{count}}",
  "allocation.student": "Student",
  "allocation.destination": "Fixed class",
  "allocation.destinationFor": "Fixed class for {{name}}",
  "allocation.automatic": "Allocate automatically",
  "allocation.rules": "Allocation options",
  "allocation.rulesFor": "Allocation options for {{name}}",
  "allocation.allowed": "Allowed classes",
  "allocation.allClasses": "All prepared classes",
  "allocation.selectedClasses": "Selected classes only",
  "allocation.rulesHint":
    "Fixed assignments take priority. Automatic allocation uses only allowed classes and their capacities.",
  "allocation.rulesBack": "Back to student selection",
  "allocation.empty": "No unassigned students are available on this date",
  "allocation.studentHint":
    "Students without a class on the selected date are listed. The preview also checks future enrollments.",
  "allocation.preview": "Propose allocation",
  "allocation.classSummary": "Proposed classes",
  "allocation.assigned": "Proposed students",
  "allocation.used": "{{count}} of {{capacity}} places",
  "allocation.reviewHint":
    "Nothing has been saved yet. Review classes and individual students. Confirmation saves all classes and enrollments together.",
  "allocation.assignment": "Assignment method",
  "allocation.manual": "Fixed class",
  "allocation.auto": "Automatic allocation",
  "allocation.unassigned": "No proposed class",
  "allocation.confirm": "Create classes and enroll students",
  "allocation.blocked":
    "The proposal contains conflicts. Correct the request and generate a new preview.",
  "allocation.done": "Classes and student enrollments have been saved",
  "allocation.createdCount": "Created classes: {{count}}",
  "allocation.enrolledCount": "Enrolled students: {{count}}",
  "allocation.openClass": "Open class",
  "allocation.close": "Finish",
  "allocation.sessionChanged": "Your session changed. Reopen allocation.",
  "allocation.stale": "The source data changed. Return to the request and generate a new preview.",
  "allocation.invalid":
    "Could not save this allocation. Check the school year, date, classes and preview conflicts.",
  "allocation.conflict.class_name_exists":
    "A class with this name already exists in this school year.",
  "allocation.conflict.teacher_missing_or_inactive":
    "The class teacher is unavailable or inactive.",
  "allocation.conflict.teacher_role_missing": "The selected account does not have a teacher role.",
  "allocation.conflict.student_missing_or_inactive": "The student is unavailable or inactive.",
  "allocation.conflict.student_role_missing": "The account does not have a student role.",
  "allocation.conflict.existing_enrollment_overlap":
    "The student already has an overlapping current or future enrollment.",
  "allocation.conflict.invalid_allowed_class_keys":
    "Allowed classes are invalid. Select them again.",
  "allocation.conflict.invalid_selected_class_key":
    "The fixed class is unavailable or not allowed.",
  "allocation.conflict.selected_class_capacity_exceeded":
    "The fixed class does not have enough capacity.",
  "allocation.conflict.allocation_unassigned":
    "No allowed class with remaining capacity could be found for the student.",
  "allocation.conflict.unknown": "This record requires review.",
} satisfies MessageShape<typeof cs>;
