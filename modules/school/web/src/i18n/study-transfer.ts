import type { MessageShape } from "@bod/core";

export const cs = {
  "importPlan.validate": "Ověřit na serveru školy",
  "importPlan.save": "Importovat nové události ({{count}})",
  "importPlan.done": "Import dokončen. Nové události: {{count}}.",
  "importPlan.new": "Nová událost",
  "importPlan.created": "Uloženo",
  "importPlan.existing": "Už je v historii",
  "importPlan.invalid": "Chybějící nebo neznámý kód",
  "importPlan.duplicate": "Opakovaný zdroj nebo událost",
  "importPlan.conflict": "Rozpor s historií nebo zdrojem",
  "importPlan.reviewPlan": "Výsledek kontroly školy. Nových: {{count}}, celkem: {{total}}.",
  "importPlan.fix": "Před importem opravte označené řádky v souboru.",
  "transfer.types": "Typy událostí do šablony (event_type)",
  "transfer.event": "{{row}}. {{type}}",
  "transfer.title": "Porovnat historii před přenosem",
  "transfer.hint":
    "Šablona obsahuje ID vybraného žáka a zařízení. Doplňte datum ve formátu RRRR-MM-DD a zdroj každé události. Porovnání probíhá v zařízení. Až při ověření odešlete údaje škole. Import potvrdíte zvlášť.",
  "transfer.template": "Stáhnout šablonu pro vybraného žáka",
  "transfer.file": "Historie ve formátu JSON (verze 1)",
  "transfer.invalid": "Použijte šablonu verze 1 s 1 až 500 událostmi do 1 MB.",
  "transfer.invalidRow": "Událost {{row}} má chybný typ, datum, zdroj nebo údaj mimo šablonu.",
  "transfer.wrongScope": "Soubor patří jinému žákovi nebo zařízení. Vyberte odpovídající šablonu.",
  "transfer.wait": "Pro porovnání zobrazte i nahrazené záznamy a načtěte všechny stránky historie.",
  "transfer.clear": "Odebrat podklady z porovnání",
  "transfer.summary":
    "Celkem {{total}}, shodných {{present}}, k doplnění {{missing}}. Ostatní řádky vyžadují kontrolu.",
  "transfer.duplicate": "Stejný typ a datum se v souboru opakují",
  "transfer.present": "Shodný záznam",
  "transfer.conflict":
    "Stejný typ a datum už existují. Ověřte původní záznam a případně ho opravte.",
  "transfer.corrected": "Záznam byl nahrazen opravou. Ověřte návaznost.",
  "transfer.missingCode": "Doplňte kód změny oboru nebo formy studia",
  "transfer.missing": "Chybí v historii",
  "transfer.prepare": "Připravit událost",
  "transfer.blocked": "Historii nelze ověřit nebo už událost obsahuje. Vraťte se k porovnání.",
  "transfer.review": "Zkontrolujte kódy a zdroj. Uloží se pouze tato událost.",
} as const;

export const en = {
  "importPlan.validate": "Check on school server",
  "importPlan.save": "Import new events ({{count}})",
  "importPlan.done": "Import complete. New events: {{count}}.",
  "importPlan.new": "New event",
  "importPlan.created": "Saved",
  "importPlan.existing": "Already recorded",
  "importPlan.invalid": "Missing or unknown code",
  "importPlan.duplicate": "Duplicate source or event",
  "importPlan.conflict": "History or source conflict",
  "importPlan.reviewPlan": "School check. New: {{count}}, total: {{total}}.",
  "importPlan.fix": "Correct the flagged file rows before importing.",
  "transfer.types": "Event types for the template (event_type)",
  "transfer.event": "{{row}}. {{type}}",
  "transfer.title": "Compare history before transfer",
  "transfer.hint":
    "The template includes the selected student and institution IDs. Enter dates as YYYY-MM-DD and a source for each event. Comparison runs on this device. Only the server check sends data to the school. Confirm the import separately.",
  "transfer.template": "Download template for selected student",
  "transfer.file": "History in JSON format (version 1)",
  "transfer.invalid": "Use the version 1 template with 1 to 500 events up to 1 MB.",
  "transfer.invalidRow": "Event {{row}} has an invalid type, date, source or unexpected field.",
  "transfer.wrongScope":
    "The file belongs to another student or institution. Choose the matching template.",
  "transfer.wait": "Include superseded records and load every page of history to compare events.",
  "transfer.clear": "Clear comparison",
  "transfer.summary":
    "Total {{total}}, matching {{present}}, missing {{missing}}. Check the remaining entries.",
  "transfer.duplicate": "Repeated event type and date in the file",
  "transfer.present": "Matching record",
  "transfer.conflict":
    "This type and date already exist. Review the original record and correct it if necessary.",
  "transfer.corrected": "A correction superseded this record. Check its history.",
  "transfer.missingCode": "Enter the field or study mode code",
  "transfer.missing": "Missing from history",
  "transfer.prepare": "Prepare event",
  "transfer.blocked":
    "History is unavailable or already contains the event. Return to the comparison.",
  "transfer.review": "Check the codes and source. Only this event will be saved.",
} satisfies MessageShape<typeof cs>;
