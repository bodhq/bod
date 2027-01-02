import type { MessageShape } from "./catalog";

export const cs = {
  "command.verify": "Ověřit výsledek",
  "command.reload": "Načíst uložený koncept",
  "command.reloadTitle": "Nahradit rozepsané změny?",
  "command.reloadHint":
    "Uložený koncept nahradí obsah editoru včetně výběru příloh. Neuložené změny ztratíte.",
  "command.saved": "Uloženo",
  "command.inputsMissing": "Chybí aktuální podklady. Obnovte údaje a zkuste akci znovu.",
  "command.uncertain":
    "Odpověď na uložení se ztratila. Ověření zopakuje původní příkaz. Údaje zatím nelze měnit.",
  "command.closeTitle": "Zavřít bez ověření výsledku?",
  "command.closeHint":
    "Zápis už mohl být uložen. Zavření jej nevrátí zpět. Před další úpravou ověřte aktuální stav.",
  "command.sessionChanged": "Přihlášení se změnilo. Otevřete formulář znovu.",
  "system.title": "Systém",
  "system.modules": "Knihovna modulů",
  "system.configuration": "Jazyk a čas školy",
  "system.configurationHint":
    "Výchozí jazyk školy se použije, pokud uživatel nemá vlastní volbu jazyka.",
  "system.locale": "Výchozí jazyk",
  "system.timezone": "Časové pásmo školy",
  "system.timezoneHint":
    "Časové pásmo určuje převod místního času výuky na konkrétní okamžik. Již uložené okamžiky se změnou nepřepisují.",
  "system.policies": "Pravidla zpracování dat",
  "system.policiesHint":
    "Evidence účelu, právního základu, příjemců a uchování dat. Uložení pravidla samo data nemaže ani nepotvrzuje soulad s předpisy.",
  "system.noPolicies": "Žádné datové oblasti k zobrazení",
  "system.readOnly": "Pravidla můžete prohlížet. Změny může uložit správce školy nebo rolí.",
  "system.policyDetails": "Podrobnosti pravidla",
  "system.policyDetailsFor": "Podrobnosti pravidla · {{name}}",
  "system.reviewed": "Poslední kontrola",
  "system.auditManual": "Pravidlo samo záznamy auditu nemaže",
  "system.auditCutoff": "Záznamy starší než",
  "system.auditNoDays": "Bez pevné lhůty nelze určit datum.",
  "system.auditPreviewHint":
    "Datum je orientační. Před vyřazením prověřte kopie profilů včetně smazaných účtů, chráněnou historii a zálohy.",
  "system.fixedDays": "Pevná lhůta ve dnech",
  "system.invalidDays": "Zadejte celé číslo od {{min}} do {{max}} nebo pole nechte prázdné.",
  "system.recipientLimit": "Zadejte {{min}} až {{max}} příjemců, každého na samostatný řádek.",
  "system.policyReload":
    "Aktuální pravidlo nelze ověřit. Návrh zůstává ve formuláři. Načtěte pravidlo znovu.",
  "system.policyChanged":
    "Pravidlo se mezitím změnilo. Níže jsou aktuální hodnoty ze serveru. Po porovnání návrh zkontrolujte a uložte.",
  "system.policyEmpty": "Nevyplněno",
  "system.policyOverlap":
    "Obě verze mění stejné údaje ({{fields}}). Vyberte, které hodnoty mají zůstat v návrhu.",
  "system.policyKeep": "Při střetu ponechat moje hodnoty",
  "system.policyTake": "Při střetu převzít hodnoty ze serveru",
  "system.policyMerge": "Sloučit změny do návrhu",
  "system.policyRequired": "Vyplňte všechna pole kromě pevné lhůty ve dnech.",
  "system.editPolicy": "Upravit pravidlo",
  "system.configured": "Nastaveno",
  "system.unconfigured": "Nenastaveno",
  "system.purpose": "Účel zpracování",
  "system.lawfulBasis": "Právní základ",
  "system.source": "Zdroj údajů",
  "system.recipients": "Příjemci údajů",
  "system.recipientsHint": "Každého příjemce zadejte na samostatný řádek.",
  "system.retentionDays": "Doba uchování ve dnech, pokud je pevná",
  "system.retentionRule": "Pravidlo uchování a jeho počátek",
  "system.dataset.users.identity": "Identita uživatelů",
  "system.dataset.users.contacts": "Kontaktní údaje",
  "system.dataset.users.gender": "Údaje o pohlaví",
  "system.dataset.school.enrollments": "Zařazení do tříd",
  "system.dataset.school.teacher_qualifications": "Kvalifikace učitelů",
  "system.dataset.school.student_access_contexts": "Přístupová pověření žáků",
  "system.dataset.school.parent_relationships": "Rodinné vazby",
  "system.dataset.school.group_memberships": "Členství ve skupinách",
  "system.dataset.timetable.inputs_and_snapshots": "Podklady a verze rozvrhu",
  "system.dataset.classbook.lessons": "Záznamy třídnice",
  "system.dataset.classbook.attendance": "Docházka",
  "system.dataset.classbook.excuse_requests": "Omluvenky",
  "system.dataset.communication.messages": "Zprávy",
  "system.dataset.grading.grades": "Hodnocení",
  "system.dataset.assignments.submissions": "Odevzdané úkoly",
  "system.dataset.calendar.events": "Školní akce",
  "system.dataset.reservations.records": "Rezervace",
  "system.dataset.forms.responses": "Odpovědi formulářů",
  "system.dataset.core.media": "Soubory a přílohy",
  "system.dataset.core.notifications": "Oznámení",
  "system.dataset.core.audit": "Audit změn",
  "system.dataset.core.import_plans": "Plány importu",
  "media.preview": "Náhled",
  "media.previewTruncated": "Zobrazená je jen část dokumentu. Celý obsah získáte stažením souboru.",
  "media.previewUnavailable": "Náhled tohoto souboru není dostupný",
  "command.committedHint":
    "Server potvrzuje uložení příkazu. Opakováním stejného příkazu lze získat jeho výsledek bez druhého zápisu.",
  "command.unknownHint":
    "Server zatím uložení nepotvrdil. Tento stav neznamená, že se změna neprovedla.",
} as const;

export const en = {
  "command.verify": "Verify result",
  "command.reload": "Load saved draft",
  "command.reloadTitle": "Replace your changes?",
  "command.reloadHint":
    "The saved draft will replace your work and selected attachments. You will lose unsaved changes.",
  "command.saved": "Saved",
  "command.inputsMissing": "Current inputs are missing. Refresh the data and try again.",
  "command.uncertain":
    "The save response was lost. Verification retries the original command. Details cannot be edited until it is verified.",
  "command.closeTitle": "Close without verifying the result?",
  "command.closeHint":
    "The change may already be saved. Closing does not undo it. Verify the current state before making another change.",
  "command.sessionChanged": "Your session has changed. Open the form again.",
  "system.title": "System",
  "system.modules": "Module library",
  "system.configuration": "School language and time",
  "system.configurationHint":
    "The school default is used when a user has no personal language preference.",
  "system.locale": "Default language",
  "system.timezone": "School time zone",
  "system.timezoneHint":
    "The time zone converts local teaching times to specific instants. Changing it does not rewrite previously stored instants.",
  "system.policies": "Data processing policies",
  "system.policiesHint":
    "Record purposes, lawful bases, recipients and retention. Saving a policy does not delete data or certify legal compliance.",
  "system.noPolicies": "No datasets to display",
  "system.readOnly": "You can review policies. A school or role administrator can save changes.",
  "system.policyDetails": "Policy details",
  "system.policyDetailsFor": "Policy details · {{name}}",
  "system.reviewed": "Last reviewed",
  "system.auditManual": "This policy does not delete audit records automatically",
  "system.auditCutoff": "Records older than",
  "system.auditNoDays": "A fixed number of days is needed to calculate the cutoff.",
  "system.auditPreviewHint":
    "The cutoff is an estimate. Review profile copies including deleted accounts, protected history and backups before removal.",
  "system.fixedDays": "Fixed retention period in days",
  "system.invalidDays": "Enter a whole number from {{min}} to {{max}} or leave this field empty.",
  "system.recipientLimit": "Enter {{min}} to {{max}} recipients, one per line.",
  "system.policyReload":
    "The current policy could not be verified. Your draft is still here. Reload the policy.",
  "system.policyChanged":
    "The policy changed. The latest server values are shown below. Review your draft after merging and save it separately.",
  "system.policyEmpty": "Not set",
  "system.policyOverlap":
    "Both versions changed the same fields ({{fields}}). Choose which values to keep in your draft.",
  "system.policyKeep": "Keep my values for conflicts",
  "system.policyTake": "Use server values for conflicts",
  "system.policyMerge": "Merge changes into draft",
  "system.policyRequired": "Fill in all fields except the optional fixed retention period.",
  "system.editPolicy": "Edit policy",
  "system.configured": "Configured",
  "system.unconfigured": "Not configured",
  "system.purpose": "Processing purpose",
  "system.lawfulBasis": "Lawful basis",
  "system.source": "Data source",
  "system.recipients": "Data recipients",
  "system.recipientsHint": "Enter one recipient per line.",
  "system.retentionDays": "Retention in days, if fixed",
  "system.retentionRule": "Retention rule and starting point",
  "system.dataset.users.identity": "User identities",
  "system.dataset.users.contacts": "Contact details",
  "system.dataset.users.gender": "Gender data",
  "system.dataset.school.enrollments": "Class enrollments",
  "system.dataset.school.teacher_qualifications": "Teacher qualifications",
  "system.dataset.school.student_access_contexts": "Student access authorizations",
  "system.dataset.school.parent_relationships": "Family relationships",
  "system.dataset.school.group_memberships": "Group memberships",
  "system.dataset.timetable.inputs_and_snapshots": "Timetable inputs and versions",
  "system.dataset.classbook.lessons": "Classbook records",
  "system.dataset.classbook.attendance": "Attendance",
  "system.dataset.classbook.excuse_requests": "Excuse requests",
  "system.dataset.communication.messages": "Messages",
  "system.dataset.grading.grades": "Grades",
  "system.dataset.assignments.submissions": "Assignment submissions",
  "system.dataset.calendar.events": "School events",
  "system.dataset.reservations.records": "Reservations",
  "system.dataset.forms.responses": "Form responses",
  "system.dataset.core.media": "Files and attachments",
  "system.dataset.core.notifications": "Notifications",
  "system.dataset.core.audit": "Change audit",
  "system.dataset.core.import_plans": "Import plans",
  "media.preview": "Preview",
  "media.previewTruncated":
    "Only part of this document is shown. Download the file for its full contents.",
  "media.previewUnavailable": "No preview is available for this file",
  "command.committedHint":
    "The server confirms the command was committed. Replaying the same command can retrieve its result without a second write.",
  "command.unknownHint":
    "The server has not confirmed the command yet. This does not mean the change was not made.",
} satisfies MessageShape<typeof cs>;

type DatasetMessageKey = Extract<keyof typeof cs, `system.dataset.${string}`>;

export function datasetMessageKey(dataset: string): DatasetMessageKey | undefined {
  const key = `system.dataset.${dataset}`;
  return Object.hasOwn(cs, key) ? (key as DatasetMessageKey) : undefined;
}
