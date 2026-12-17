import type { MessageShape } from "@bod/core";

export const cs = {
  "work.resendFiles": "Upravte své řešení. Potřebné soubory přiložte znovu.",
  "work.title": "Moje řešení",
  "work.uploading": "Nahrávám soubor {{current}} z {{count}}",
  "work.filesHint": "Soubory se odešlou až při odevzdání. Do konceptu se uloží pouze text.",
  "work.hint": "Koncept si můžete uložit a pokračovat později. Učiteli jej předáte až odevzdáním.",
  "work.saved": "Koncept uložen:",
  "work.save": "Uložit koncept",
  "work.uncertain":
    "Uložení konceptu nemá potvrzenou odpověď. Ověřte původní zápis, než budete pokračovat.",
  "work.reload": "Načíst uložený koncept",
  "work.reloadTitle": "Nahradit rozepsané řešení?",
  "work.reloadHint":
    "Načte se aktuální koncept ze serveru a nahradí text v editoru. Současný rozepsaný text se nezachová.",
} as const;

export const en = {
  "work.resendFiles": "Revise your work and reattach any required files.",
  "work.title": "My work",
  "work.uploading": "Uploading file {{current}} of {{count}}",
  "work.filesHint": "Files are sent when you submit. Only the text is saved in a draft.",
  "work.hint":
    "Save a draft and continue later. Your teacher receives the work when you submit it.",
  "work.saved": "Draft saved:",
  "work.save": "Save draft",
  "work.uncertain":
    "Saving the draft has not been confirmed. Verify the original write before continuing.",
  "work.reload": "Load saved draft",
  "work.reloadTitle": "Replace the current work?",
  "work.reloadHint":
    "The latest server draft will replace the text in the editor. Your current unsaved text will not be kept.",
} satisfies MessageShape<typeof cs>;
