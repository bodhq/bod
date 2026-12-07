import { type MessageShape, registerTranslations } from "@bod/core";

const cs = {
  "import.issue.unknownRole":
    "Školní kontext vlastní role účtu {{value}} není dostupný. Import tohoto účtu musí ověřit správce rolí.",
  "import.dataHint": "Zkopírujte až 100 řádků z tabulky. Pořadí sloupců najdete ve vzoru.",
  "import.instructions": "Sloupce a přiřazování rodičů",
  "import.summary.accounts": "Nové účty: {{count}}",
  "import.summary.classes": "Nové třídy: {{count}}",
  "import.summary.enrollments": "Zařazení: {{count}}",
  "import.summary.links": "Přiřazení rodičů: {{count}}",

  "import.createLink": "Nové přiřazení",
  "import.createEnrollment": "Nové zařazení",
  "import.column.student": "Přihlášení žáka",
  "import.column.studentFirst": "Jméno žáka",
  "import.column.studentLast": "Příjmení žáka",
  "import.column.class": "Třída",
  "import.column.parent": "Přihlášení rodiče",
  "import.column.parentFirst": "Jméno rodiče",
  "import.column.parentLast": "Příjmení rodiče",
  "import.column.email": "E-mail rodiče",
  "import.column.phone": "Telefon rodiče",

  "import.open": "Importovat žáky a rodiče",
  "import.description":
    "Vložte žáky, třídy a nepovinné rodiče z tabulky. Účty rozpoznáme podle přihlášení.",
  "import.template": "Stáhnout vzor tabulky",
  "import.data": "Seznam žáků a rodičů",
  "import.columns":
    "Sloupce oddělené tabulátorem: přihlášení žáka, jméno, příjmení, třída, přihlášení rodiče, jméno rodiče, příjmení rodiče, e-mail rodiče, telefon rodiče. Nejvýše 100 řádků.",
  "import.parentHint":
    "Rodiče můžete vynechat. Pro více rodičů zopakujte řádek žáka. U sourozenců použijte stejné přihlášení rodiče. Párujeme pouze podle přihlášení, nikdy podle příjmení nebo e-mailu.",
  "import.reviewTitle": "Zkontrolovat import",
  "import.rowCount": "Řádků: {{count}}",
  "import.existingHint":
    "Stávající účty a hesla zůstanou beze změny. Zařazení je na celý školní rok.",
  "import.newClassHint":
    "Nové třídy vzniknou bez ročníku a třídního učitele. Tyto údaje potom doplníte v detailu třídy.",
  "import.fixIssues": "Nejprve opravte seznam",
  "import.line": "Řádek {{line}}",
  "import.student": "Žák",
  "import.class": "Třída",
  "import.parent": "Rodič",
  "import.existingAccount": "Existující účet",
  "import.createAccount": "Nový účet",
  "import.createClass": "Nová třída",
  "import.noParent": "Bez rodiče",
  "import.preview": "Zobrazit náhled",
  "import.edit": "Upravit seznam",
  "import.confirm": "Potvrdit a uložit import",
  "import.refreshReview": "Aktualizovat náhled",
  "import.loading": "Ověřuji aktuální účty a přiřazení…",
  "import.progress": "Uloženo {{completed}} z {{total}} kroků. Nezavírejte okno.",
  "import.changedReview":
    "Data se od náhledu změnila. Zkontrolujte aktualizovaný náhled před pokračováním.",
  "import.partialHint":
    "Už uložené účty a přiřazení zůstávají zachované. Stáhněte dosud vydaná hesla a aktualizujte náhled; zbývající kroky lze potom potvrdit znovu.",
  "import.credentialsMissingTitle": "U některých účtů chybí dočasné heslo",
  "import.credentialsMissing":
    "Účet mohl vzniknout před ztrátou odpovědi: {{usernames}}. Nevytvářejte ho znovu. Nové heslo vydejte ve správě účtů.",
  "import.doneTitle": "Import je dokončený",
  "import.doneDescription":
    "Účty a přiřazení byly uloženy. Nové přihlašovací údaje si stáhněte a každému člověku předejte pouze jeho vlastní údaje.",
  "import.noChanges": "Všechny účty a přiřazení ze seznamu už existují. Nic se nevytvářelo znovu.",
  "import.afterImport":
    "Ve třídách můžete doplnit třídní učitele a zkontrolovat seznamy žáků. U existujících účtů se používají jejich dosavadní přihlašovací údaje.",
  "import.finish": "Dokončit",
  "import.saved.accounts": "Vytvořené účty",
  "import.saved.classes": "Vytvořené třídy",
  "import.saved.enrollments": "Uložená zařazení žáků",
  "import.saved.links": "Uložená přiřazení rodičů",
  "import.sessionChanged": "Přihlášení se změnilo. Otevřete import znovu.",
  "import.closeTitle": "Zavřít import?",
  "import.closeCredentials":
    "Nejprve si stáhněte nová hesla. Po zavření je už nelze znovu zobrazit. Uložené změny zůstanou zachované.",
  "import.closePartial":
    "Dosud uložené změny zůstanou zachované. Neprovedené kroky se po zavření nedokončí.",
  "import.closeDraft": "Vložený seznam se po zavření ztratí.",
  "import.closeConfirm": "Zavřít import",
  "import.issue.columns":
    "Zkontrolujte pořadí nejvýše devíti sloupců. Údaje rodiče musí začínat jeho přihlašovacím jménem.",
  "import.issue.invalidAccount": "Neplatné přihlášení nebo kontaktní údaje: {{value}}.",
  "import.issue.missingName": "U nového účtu doplňte jméno a příjmení: {{value}}.",
  "import.issue.conflictingAccount":
    "Údaje účtu se rozcházejí s jiným řádkem nebo s existujícím účtem: {{value}}.",
  "import.issue.inactiveAccount":
    "Účet {{value}} je neaktivní. Nejprve ověřte jeho stav ve správě účtů.",
  "import.issue.wrongRole":
    "Účet {{value}} nemá požadovanou roli žáka nebo rodiče. Role se importem nemění.",
  "import.issue.conflictingClass": "Žák {{value}} je v seznamu uvedený v různých třídách.",
  "import.issue.ambiguousClass":
    "Názvu {{value}} odpovídá více tříd tohoto školního roku. Nejdříve je rozlište v evidenci tříd.",
  "import.issue.invalidClass": "Doplňte platný název třídy, nejvýše 30 znaků: {{value}}.",
  "import.issue.enrollmentConflict":
    "Žák {{value}} už má v tomto školním roce jiné nebo částečné zařazení. Upravte ho v detailu třídy.",
  "import.issue.missingYear":
    "Školní rok se změnil nebo není dostupný. Zavřete import a vyberte školní rok znovu.",
  "import.issue.rowLimit": "Vložte 1 až 100 řádků žáků. Hlavička staženého vzoru se nepočítá.",

  "classes.teacherUnavailable": "Účet učitele není dostupný",
  "classes.removeTitle": "Odstranit třídu?",
  "classes.removeDescription":
    "Odstraníte třídu {{name}}. Pokud má navazující záznamy, systém odstranění odmítne.",
  "classes.remove": "Odstranit třídu",

  "groups.description":
    "Pro běžnou výuku zvolte celou třídu, pro dělenou výuku sestavte menší skupiny.",
  "groups.creationDescription":
    "Použijte celou třídu, rozdělte ji automaticky nebo spojte konkrétní žáky.",
  "groups.emptyDescription":
    "Začněte skupinou celé třídy. Další skupiny připravte podle skutečného dělení výuky.",
  "groups.selectClass": "Vyberte třídu.",
  "groups.wholeClass": "Použít celou třídu",
  "groups.wholeClassDescription":
    "Pro běžnou společnou výuku. Skupina automaticky zahrne žáky vybrané třídy i jejich pozdější příchody a odchody.",
  "groups.class": "Třída",
  "groups.createClassGroup": "Vytvořit skupinu třídy",

  "classes.title": "Třídy",
  "classes.description":
    "Založte třídu, vyberte třídního učitele a přidejte žáky ze školního seznamu.",
  "classes.create": "Nová třída",
  "classes.needYear": "Nejprve založte školní rok",
  "classes.openYears": "Přejít na školní roky",
  "classes.search": "Hledat třídu nebo třídního učitele",
  "classes.students": "Žáků: {{count}}",
  "classes.grade": "{{grade}}. ročník",
  "classes.noTeacher": "Třídní učitel není přiřazen",
  "classes.open": "Otevřít třídu",
  "classes.empty": "Zatím nemáte žádné třídy",
  "classes.emptyHint":
    "Tlačítkem Nová třída založíte první třídu. Potom vyberete její žáky najednou.",
  "classes.noMatch": "Žádná odpovídající třída",
  "classes.back": "Zpět na třídy",
  "classes.edit": "Upravit třídu",
  "classes.save": "Uložit třídu",
  "classes.classDescription": "Žáci třídy a jejich přiřazení pro tento školní rok.",
  "classes.formHint":
    "Po založení třídy můžete rovnou přidat její žáky. Třídního učitele lze doplnit později.",
  "classes.createAndContinue": "Vytvořit a otevřít třídu",
  "classes.teacherHint":
    "Učitelské účty zatím nejsou dostupné. Založte je ve správě přístupů a třídního učitele doplňte později.",
  "classes.cancel": "Zrušit",

  "families.sessionChanged": "Přihlášení se změnilo. Otevřete přiřazení znovu.",
  "families.title": "Žáci a rodiče",
  "families.description":
    "Přehled rodičů přiřazených k jednotlivým žákům. Jeden rodič může mít více dětí.",
  "families.search": "Hledat žáka nebo rodiče",
  "families.student": "Žák",
  "families.parents": "Rodiče",
  "families.unavailable": "Nedostupný účet rodiče",
  "families.unassigned": "Bez přiřazeného rodiče",
  "families.edit": "Upravit rodiče",
  "families.noStudents": "Žádní odpovídající žáci",
  "families.accountsHint": "Rodičovské účty můžete založit hromadně ve správě přístupů.",
  "families.accounts": "Správa účtů",
  "families.selectionHint": "Vyberte rodiče žáka. Účty rodičů zůstanou zachované.",
  "families.selected": "Vybráno: {{count}}",
  "families.parentSearch": "Hledat rodiče",
  "families.inactive": "Neaktivní účet",
  "families.noParents": "Žádní odpovídající rodiče",
  "families.saveError":
    "Část změn se mohla uložit. Aktuální přiřazení bylo znovu načteno; výběr zůstává zachovaný pro opakování.",
  "families.save": "Uložit přiřazení",
  "families.saved": "Přiřazení rodičů bylo uloženo.",
  "families.discardTitle": "Zahodit změny přiřazení?",
  "families.discardDescription": "Neuložený výběr rodičů se zruší.",
  "families.discard": "Zahodit změny",

  "navigation.title": "Škola",
  "navigation.people": "Žáci a třídy",
  "navigation.curriculum": "Předměty a obory",
  "navigation.years": "Školní roky",
} as const;
const en = {
  "import.issue.unknownRole":
    "The custom role context for {{value}} is unavailable. A role administrator must review this account import.",
  "import.dataHint": "Copy up to 100 spreadsheet rows. Column order is shown in the template.",
  "import.instructions": "Columns and parent assignments",
  "import.summary.accounts": "New accounts: {{count}}",
  "import.summary.classes": "New classes: {{count}}",
  "import.summary.enrollments": "Enrollments: {{count}}",
  "import.summary.links": "Parent assignments: {{count}}",

  "import.createLink": "New parent assignment",
  "import.createEnrollment": "New enrollment",
  "import.column.student": "Student username",
  "import.column.studentFirst": "Student first name",
  "import.column.studentLast": "Student last name",
  "import.column.class": "Class",
  "import.column.parent": "Parent username",
  "import.column.parentFirst": "Parent first name",
  "import.column.parentLast": "Parent last name",
  "import.column.email": "Parent email",
  "import.column.phone": "Parent phone",

  "import.open": "Import students and parents",
  "import.description":
    "Paste students, classes and optional parents from a spreadsheet. Accounts are matched by username.",
  "import.template": "Download spreadsheet template",
  "import.data": "Student and parent list",
  "import.columns":
    "Tab-separated columns: student username, first name, last name, class, parent username, parent first name, parent last name, parent email, parent phone. Up to 100 rows.",
  "import.parentHint":
    "Parent columns are optional. Repeat a student row for additional parents. Use the same parent username for siblings. Matching uses usernames only, never surnames or email.",
  "import.reviewTitle": "Review import",
  "import.rowCount": "Rows: {{count}}",
  "import.existingHint":
    "Existing accounts and passwords are retained. Enrollment covers the entire school year.",
  "import.newClassHint":
    "New classes have no grade or form teacher. You can add those in class details afterwards.",
  "import.fixIssues": "Correct the list first",
  "import.line": "Row {{line}}",
  "import.student": "Student",
  "import.class": "Class",
  "import.parent": "Parent",
  "import.existingAccount": "Existing account",
  "import.createAccount": "New account",
  "import.createClass": "New class",
  "import.noParent": "No parent",
  "import.preview": "Preview import",
  "import.edit": "Edit list",
  "import.confirm": "Confirm and save import",
  "import.refreshReview": "Refresh preview",
  "import.loading": "Checking current accounts and assignments…",
  "import.progress": "Saved {{completed}} of {{total}} steps. Keep this window open.",
  "import.changedReview":
    "Data changed since the preview. Check the updated preview before continuing.",
  "import.partialHint":
    "Saved accounts and assignments are retained. Download any issued passwords and refresh the preview, then confirm the remaining steps.",
  "import.credentialsMissingTitle": "Some accounts have no received temporary password",
  "import.credentialsMissing":
    "These accounts may have been created before a response was lost: {{usernames}}. Do not recreate them. Issue a new password in account management.",
  "import.doneTitle": "Import completed",
  "import.doneDescription":
    "Accounts and assignments have been saved. Download the new credentials and give each person only their own details.",
  "import.noChanges":
    "All accounts and assignments in this list already exist. Nothing was duplicated.",
  "import.afterImport":
    "Add form teachers and review class rosters in Classes. Existing accounts keep their current credentials.",
  "import.finish": "Finish",
  "import.saved.accounts": "Accounts created",
  "import.saved.classes": "Classes created",
  "import.saved.enrollments": "Students enrolled",
  "import.saved.links": "Parents assigned",
  "import.sessionChanged": "Your session changed. Reopen the import.",
  "import.closeTitle": "Close import?",
  "import.closeCredentials":
    "Download the new passwords first. They cannot be displayed again after closing. Saved changes are retained.",
  "import.closePartial": "Saved changes are retained. Remaining steps will not run after closing.",
  "import.closeDraft": "Closing will discard the pasted list.",
  "import.closeConfirm": "Close import",
  "import.issue.columns":
    "Check the order of up to nine columns. Parent details must start with the parent username.",
  "import.issue.invalidAccount": "Invalid username or contact details: {{value}}.",
  "import.issue.missingName": "Provide first and last names for the new account: {{value}}.",
  "import.issue.conflictingAccount":
    "Account details conflict with another row or an existing account: {{value}}.",
  "import.issue.inactiveAccount":
    "Account {{value}} is inactive. Check its status in account management first.",
  "import.issue.wrongRole":
    "Account {{value}} does not have the required student or parent role. Import does not change roles.",
  "import.issue.conflictingClass": "Student {{value}} is listed in different classes.",
  "import.issue.ambiguousClass":
    "More than one class in this school year matches {{value}}. Distinguish their names first.",
  "import.issue.invalidClass": "Enter a class name of up to 30 characters: {{value}}.",
  "import.issue.enrollmentConflict":
    "Student {{value}} already has a different or partial enrollment in this school year. Review it in class details.",
  "import.issue.missingYear":
    "The school year changed or is unavailable. Close import and select the school year again.",
  "import.issue.rowLimit":
    "Enter 1 to 100 student rows. The downloaded template header does not count.",

  "classes.teacherUnavailable": "Teacher account unavailable",
  "classes.removeTitle": "Delete class?",
  "classes.removeDescription":
    "Delete class {{name}}. The system will reject deletion if linked records exist.",
  "classes.remove": "Delete class",

  "groups.description":
    "Use a whole class for regular teaching, or smaller groups for split lessons.",
  "groups.creationDescription":
    "Use a whole class, split it automatically, or combine individual students.",
  "groups.emptyDescription":
    "Start with a whole-class group. Add further groups for lessons that are actually split.",
  "groups.selectClass": "Select a class.",
  "groups.wholeClass": "Use a whole class",
  "groups.wholeClassDescription":
    "For regular whole-class teaching. Membership automatically follows the selected class, including later arrivals and departures.",
  "groups.class": "Class",
  "groups.createClassGroup": "Create class group",

  "classes.title": "Classes",
  "classes.description":
    "Create a class, select its form teacher and add students from the school directory.",
  "classes.create": "New class",
  "classes.needYear": "Create a school year first",
  "classes.openYears": "Open school years",
  "classes.search": "Search classes or form teachers",
  "classes.students": "Students: {{count}}",
  "classes.grade": "Grade {{grade}}",
  "classes.noTeacher": "No form teacher assigned",
  "classes.open": "Open class",
  "classes.empty": "No classes yet",
  "classes.emptyHint":
    "Use New class to create your first class. Then select its students in bulk.",
  "classes.noMatch": "No matching classes",
  "classes.back": "Back to classes",
  "classes.edit": "Edit class",
  "classes.save": "Save class",
  "classes.classDescription": "Students and their enrollment for this school year.",
  "classes.formHint":
    "After creating a class you can add its students immediately. The form teacher can be assigned later.",
  "classes.createAndContinue": "Create and open class",
  "classes.teacherHint":
    "No teacher accounts are available yet. Create them in access management and assign the form teacher later.",
  "classes.cancel": "Cancel",

  "families.sessionChanged": "Your session changed. Reopen the assignments.",
  "families.title": "Students and parents",
  "families.description":
    "Parents assigned to each student. One parent can be linked to multiple children.",
  "families.search": "Search students or parents",
  "families.student": "Student",
  "families.parents": "Parents",
  "families.unavailable": "Unavailable parent account",
  "families.unassigned": "No parent assigned",
  "families.edit": "Edit parents",
  "families.noStudents": "No matching students",
  "families.accountsHint": "Parent accounts can be created in bulk in access management.",
  "families.accounts": "Manage accounts",
  "families.selectionHint": "Select the student’s parents. Parent accounts are retained.",
  "families.selected": "Selected: {{count}}",
  "families.parentSearch": "Search parents",
  "families.inactive": "Inactive account",
  "families.noParents": "No matching parents",
  "families.saveError":
    "Some changes may have been saved. Current assignments have been reloaded; your selection is retained for retry.",
  "families.save": "Save assignments",
  "families.saved": "Parent assignments saved.",
  "families.discardTitle": "Discard assignment changes?",
  "families.discardDescription": "Your unsaved parent selection will be discarded.",
  "families.discard": "Discard changes",

  "navigation.title": "School",
  "navigation.people": "Students and classes",
  "navigation.curriculum": "Subjects and programmes",
  "navigation.years": "School years",
} satisfies MessageShape<typeof cs>;

// agenda vlastni svuj jmenny prostor a slovniky dodava ve vlastnim balicku
declare module "@bod/core" {
  interface TranslationCatalogs {
    school: typeof cs;
  }
}
registerTranslations("school", { cs, en });
