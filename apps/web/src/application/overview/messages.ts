import { type MessageShape, registerTranslations } from "@bod/core";

const cs = {
  "setup.groups.title": "Skupiny pro výuku",
  "setup.groups.description":
    "Pro společnou výuku použijte celou třídu. Dělení i spojování žáků napříč třídami nastavíte pouze tam, kde je potřebujete.",
  "setup.groups.action": "Připravit skupiny",

  "setup.accessTitle": "Zpřístupněte školní agendy",
  "setup.accessDescription":
    "Administrátorský účet zatím spravuje pouze účty a role. Pro nastavení školy je potřeba přidělit přístup ke školním agendám.",
  "setup.accessAction": "Nastavit oprávnění",
  "setup.accessHint":
    "Otevřete roli Administrátor a upravte její oprávnění. Pro evidenci tříd potřebujete správu školy, pro prostory správu učeben a pro rozvrh jeho přípravu. Změny platí pro všechny účty s touto rolí.",

  "setup.title": "Příprava školy",
  "setup.description":
    "Postupujte od základních údajů k výuce. Přehled se aktualizuje podle uložených dat.",
  "setup.progress": "Připraveno: {{count}} z {{total}} oblastí",
  "setup.next": "Doporučený další krok",
  "setup.remaining": "Zbývá připravit",
  "setup.open": "Otevřít",
  "setup.completed": "Již připravené oblasti",
  "setup.published": "Publikováno",
  "setup.classGaps": "Bez třídy: {{students}} žáků. Bez třídního učitele: {{teachers}} tříd.",
  "setup.scopeHint":
    "Přehled kontroluje základní údaje pro vybraný školní rok. Nenahrazuje kontrolu úplnosti školy ani validaci rozvrhu.",
  "setup.families": "Přiřadit rodiče",
  "setup.groups": "Výukové skupiny",
  "setup.year.title": "Školní rok",
  "setup.year.description":
    "Zadejte název a období. Nové třídy i výuka se budou zakládat v tomto roce.",
  "setup.year.action": "Založit školní rok",
  "setup.teachers.title": "Učitelské účty",
  "setup.teachers.description":
    "Založte učitele hromadně ze seznamu, včetně jmen a kontaktních údajů.",
  "setup.teachers.action": "Založit učitele",
  "setup.students.title": "Žákovské účty",
  "setup.students.description":
    "V třídách použijte import žáků a rodičů. Seznam připraví účty i jejich přiřazení najednou.",
  "setup.students.action": "Založit žáky",
  "setup.classes.title": "Třídy a jejich žáci",
  "setup.classes.description": "Založte třídy, vyberte třídní učitele a přiřaďte žáky hromadně.",
  "setup.classes.action": "Připravit třídy",
  "setup.subjects.title": "Vyučované předměty",
  "setup.subjects.description": "Založte předměty s názvy a zkratkami, které se zobrazí v rozvrhu.",
  "setup.subjects.action": "Doplnit předměty",
  "setup.rooms.title": "Učebny",
  "setup.rooms.description":
    "Nejprve založte typ učebny, potom místnosti a jejich kapacity. Plán budovy je nepovinný.",
  "setup.rooms.action": "Připravit učebny",
  "setup.timetable.title": "Výuka a rozvrh",
  "setup.timetable.description":
    "Připravte plán výuky, úvazky a zvonění. Rozvrh zkontrolujte a poté publikujte.",
  "setup.timetable.action": "Připravit rozvrh",

  "title.day": "Můj den",
  "title.child": "Přehled dítěte",
  "title.school": "Přehled školy",
  "account.ready": "Váš účet je připraven",
  "account.description":
    "Dostupné školní agendy najdete v hlavní navigaci. Přístup přiděluje správce školy.",
  "tasks.lessons": "Rozepsané zápisy",
  "tasks.lessonsDescription": "Zápisy od začátku měsíce do dneška, od nejstaršího.",
  "tasks.emptyLessons": "V tomto měsíci nejsou žádné rozepsané zápisy.",
  "tasks.missingTopic": "Doplnit probranou látku",
  "tasks.openLesson": "Otevřít zápis",
  "tasks.journal": "Deník výuky",
  "tasks.lessonCount": "K doplnění {{count}}",
  "tasks.drafts": "Rozpracované rozvrhy",
  "tasks.draftsDescription": "Návrhy, které ještě nebyly publikovány.",
  "tasks.emptyDrafts": "Žádné rozpracované návrhy.",
  "tasks.draftStatus": "Rozpracováno",
  "tasks.openDraft": "Otevřít návrh",
  "tasks.manage": "Plánování výuky",
  "tasks.draftCount": "Návrhy {{count}}",
  "schedule.date": "Datum výuky",
} as const;
const en = {
  "setup.groups.title": "Teaching groups",
  "setup.groups.description":
    "Use a whole class for shared teaching. Split or combine students across classes only where needed.",
  "setup.groups.action": "Prepare groups",

  "setup.accessTitle": "Enable school agendas",
  "setup.accessDescription":
    "The administrator account currently manages only accounts and roles. Assign school agenda permissions to start setting up your school.",
  "setup.accessAction": "Configure permissions",
  "setup.accessHint":
    "Edit the Administrator role and choose its permissions. School management enables classes, room management enables spaces, and timetable editing enables planning. Changes apply to everyone with this role.",

  "setup.title": "School setup",
  "setup.description":
    "Start with the basics and work towards teaching. This overview follows saved data.",
  "setup.progress": "Prepared: {{count}} of {{total}} areas",
  "setup.next": "Recommended next step",
  "setup.remaining": "To prepare",
  "setup.open": "Open",
  "setup.completed": "Prepared areas",
  "setup.published": "Published",
  "setup.classGaps":
    "Students without a class: {{students}}. Classes without a form teacher: {{teachers}}.",
  "setup.scopeHint":
    "This overview checks basic records for the selected school year. It does not certify complete school configuration or replace timetable validation.",
  "setup.families": "Assign parents",
  "setup.groups": "Teaching groups",
  "setup.year.title": "School year",
  "setup.year.description": "Set its name and dates. New classes and teaching use this year.",
  "setup.year.action": "Create school year",
  "setup.teachers.title": "Teacher accounts",
  "setup.teachers.description":
    "Create teachers in bulk from a list, including names and contact details.",
  "setup.teachers.action": "Create teachers",
  "setup.students.title": "Student accounts",
  "setup.students.description":
    "Use student and parent import in Classes to prepare accounts and assignments together.",
  "setup.students.action": "Create students",
  "setup.classes.title": "Classes and students",
  "setup.classes.description": "Create classes, select form teachers and assign students in bulk.",
  "setup.classes.action": "Prepare classes",
  "setup.subjects.title": "Subjects",
  "setup.subjects.description":
    "Add subjects with names and abbreviations to display in the timetable.",
  "setup.subjects.action": "Add subjects",
  "setup.rooms.title": "Rooms",
  "setup.rooms.description":
    "Create a room type first, then rooms and capacities. Building plans are optional.",
  "setup.rooms.action": "Prepare rooms",
  "setup.timetable.title": "Teaching and timetable",
  "setup.timetable.description":
    "Prepare a teaching plan, assignments and bell times. Validate and publish the timetable.",
  "setup.timetable.action": "Prepare timetable",

  "title.day": "My day",
  "title.child": "Child overview",
  "title.school": "School overview",
  "account.ready": "Your account is ready",
  "account.description":
    "Available school modules are in the main navigation. Your school administrator manages access.",
  "tasks.lessons": "Draft lesson records",
  "tasks.lessonsDescription": "Records from the start of this month, oldest first.",
  "tasks.emptyLessons": "There are no draft lesson records this month.",
  "tasks.missingTopic": "Add lesson topic",
  "tasks.openLesson": "Open record",
  "tasks.journal": "Lesson journal",
  "tasks.lessonCount": "To complete: {{count}}",
  "tasks.drafts": "Draft timetables",
  "tasks.draftsDescription": "Timetable versions that have not been published.",
  "tasks.emptyDrafts": "There are no draft timetables.",
  "tasks.draftStatus": "Draft",
  "tasks.openDraft": "Open draft",
  "tasks.manage": "Teaching planning",
  "tasks.draftCount": "Drafts: {{count}}",
  "schedule.date": "Lesson date",
} satisfies MessageShape<typeof cs>;
declare module "@bod/core" {
  interface TranslationCatalogs {
    overview: typeof cs;
  }
}
registerTranslations("overview", { cs, en });
