import type { MessageShape } from "@bod/core";

export const cs = {
  "review.breakStart": "Začátek přerušení",
  "review.months": "Měsíce přerušení",
  "review.periodMonths": "Celé měsíce {{full}}, započaté {{touched}}",
  "review.totalMonths": "Započaté měsíce od nástupu podle historie (orientačně)",
  "review.longBreak": "Přerušení přesahuje 24 měsíců. Před podáním ověřte data a podklady.",
  "review.departureDuringBreak":
    "Studium skončilo během přerušení. Před podáním ověřte datum ukončení a příznak PRIZN_ST.",
  "review.concurrentChanges":
    "Obor a forma studia se změnily ve stejný den. Ověřte obě změny a hlavní důvod v navazující větě.",
  "review.ambiguousTransition":
    "Ověřte pořadí změn stavu studia. Přerušení nelze jednoznačně přiřadit.",
  "review.overlappingBreaks": "Mezi dvěma přerušeními chybí záznam o návratu. Ověřte jejich data.",
  "review.missingBreak": "Před návratem chybí záznam o přerušení studia.",
  "review.loadFullHistory": "Pro kontrolu návaznosti událostí načtěte celou historii.",
  "review.relatedEvent": "Souvisí s nálezem",
  "review.moreEvents": "Další související události hledejte níže. Zbývá dohledat {{count}}.",
  "review.interruptionMonths":
    "Přerušení studia pokrývá {{full}} celých měsíců. Při započtení i částí měsíců vychází {{touched}}.",
  "review.checkField":
    "Při změně oboru zkontrolujte kód nového oboru. Samotný kód formy studia nestačí.",
  "review.checkForm":
    "Při změně formy studia zkontrolujte kód nové formy. Samotný kód oboru nestačí.",
  "review.manageAccess": "Umožňuje číst a upravovat školní matriku.",
  "review.studyChanged":
    "Událost se mezitím změnila. Vraťte se do průběhu studia a zkontrolujte aktuální záznam.",
  "review.warnings": "Upozornění ({{count}})",
  "review.reset": "Zobrazit všechny nálezy",
  "review.back": "Zpět",
  "review.includeSuperseded": "Zobrazit i záznamy nahrazené opravou",
} as const;

export const en = {
  "review.breakStart": "Interruption started",
  "review.months": "Months of interruption",
  "review.periodMonths": "Full months {{full}}, calendar months touched {{touched}}",
  "review.totalMonths": "Distinct months touched since admission (estimate from history)",
  "review.longBreak":
    "This interruption exceeds 24 months. Check dates and documentation before filing.",
  "review.departureDuringBreak":
    "The student left during an interruption. Check the end date and PRIZN_ST before submission.",
  "review.concurrentChanges":
    "The field and mode of study changed on the same day. Check both changes and the main reason in the following record.",
  "review.ambiguousTransition":
    "Check the order of study status changes. The interruption cannot be matched reliably.",
  "review.overlappingBreaks": "No resumption is recorded between interruptions. Check the dates.",
  "review.missingBreak": "No interruption is recorded before this resumption.",
  "review.loadFullHistory": "Load the full history to check how the events relate.",
  "review.relatedEvent": "Related to this finding",
  "review.moreEvents":
    "Look further down the history for related events. Still to locate {{count}}.",
  "review.interruptionMonths":
    "The interruption covers {{full}} full months or {{touched}} months including partial months.",
  "review.checkField":
    "Check the new field of study code. The study mode code alone does not identify a change of field.",
  "review.checkForm":
    "Check the new study mode code. The field of study code alone does not identify a change of mode.",
  "review.manageAccess": "Allows viewing and editing the school register.",
  "review.studyChanged":
    "The event has changed. Return to the study history and check the current record.",
  "review.warnings": "Warnings ({{count}})",
  "review.reset": "Show all findings",
  "review.back": "Back",
  "review.includeSuperseded": "Include records replaced by corrections",
} satisfies MessageShape<typeof cs>;
