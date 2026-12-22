import type { MessageShape } from "@bod/core";

export const cs = {
  "review.downloadTitle": "Stáhnout výkaz do zařízení?",
  "review.downloadHint":
    "XML obsahuje osobní údaje žáků včetně rodných čísel, pokud jsou vyplněná. Ověřte verzi výkazu a soubor uložte na místo přístupné jen oprávněným osobám.",
  "review.file": "Soubor",
  "review.manageAccess":
    "Toto oprávnění umožňuje číst výkazové údaje žáků a stáhnout celý soubor XML včetně rodných čísel. Pro samotné odborné posouzení stačí právo posuzovat výkaz a pověření školy.",
  "review.expertAccess": "Odborník potřebuje také platné pověření pro konkrétní školu.",
  "review.studyChanged":
    "Událost se mezitím změnila. Vraťte se do průběhu studia a zkontrolujte aktuální záznam.",
  "review.correctReceipt": "Opravit výsledek podání",
  "review.receiptChanged":
    "Doklad neodpovídá aktuální verzi. Zavřete případnou opravu a ověřte poslední výsledek.",
  "review.receiptHistory": "Předchozí doklady ({{count}})",
  "review.receiptReason":
    "Změňte výsledek nebo odkaz na doklad a vysvětlete proč. Původní doklad zůstane v historii.",
  "review.all": "Vše ({{count}})",
  "review.errors": "K opravě ({{count}})",
  "review.warnings": "Upozornění ({{count}})",
  "review.filter": "Závažnost nálezu",
  "review.search": "Hledat žáka, položku nebo popis chyby",
  "review.noMatches": "Výběru neodpovídá žádný nález",
  "review.reset": "Zobrazit všechny nálezy",
  "review.clear": "Místní kontrola nenašla žádné chyby ani upozornění.",
  "review.unknownStudent": "Žáka se nepodařilo přiřadit k evidenci",
  "review.collection": "Společné údaje výkazu",
  "review.record": "Opravit výkazový záznam",
  "review.back": "Zpět ke kontrole výkazu",
  "review.changed": "Podklady neodpovídají výběru. Spusťte kontrolu výkazu znovu.",
  "review.frozen":
    "Nálezy v uložené verzi zůstávají beze změny. Pro opravu zkontrolujte aktuální data.",
  "review.includeSuperseded": "Zobrazit i záznamy nahrazené opravou",
  "review.showFields": "Zobrazit všechny položky",
  "review.noFields": "Žádná položka neodpovídá hledání",
} as const;

export const en = {
  "review.downloadTitle": "Download the report to this device?",
  "review.downloadHint":
    "The XML contains personal student data, including national IDs where provided. Check the version and store the file where only authorised people can access it.",
  "review.file": "File",
  "review.manageAccess":
    "This permission allows reading student report data and downloading the full XML file including national IDs. Expert review alone requires review permission and a school assignment.",
  "review.expertAccess": "The reviewer also needs a current assignment for the school.",
  "review.studyChanged":
    "The event has changed. Return to the study history and check the current record.",
  "review.correctReceipt": "Correct submission outcome",
  "review.receiptChanged":
    "The receipt does not match the current version. Close any open correction and review the latest outcome.",
  "review.receiptHistory": "Previous receipts ({{count}})",
  "review.receiptReason":
    "Change the outcome or evidence reference and explain why. The original receipt will remain in the history.",
  "review.all": "All ({{count}})",
  "review.errors": "Needs correction ({{count}})",
  "review.warnings": "Warnings ({{count}})",
  "review.filter": "Finding severity",
  "review.search": "Find a student, field or error message",
  "review.noMatches": "No findings match your selection",
  "review.reset": "Show all findings",
  "review.clear": "The local check found no errors or warnings.",
  "review.unknownStudent": "Could not match this student to the registry",
  "review.collection": "Report details",
  "review.record": "Correct report record",
  "review.back": "Back to report review",
  "review.changed": "The source data does not match your selection. Run the report check again.",
  "review.frozen":
    "Findings in a saved version remain unchanged. Check the current data to make corrections.",
  "review.includeSuperseded": "Include records replaced by corrections",
  "review.showFields": "Show all fields",
  "review.noFields": "No fields match your search",
} satisfies MessageShape<typeof cs>;
