import type { MessageShape } from "@bod/core";

export const cs = {
  "work.resendFiles": "Upravte své řešení. Potřebné soubory přiložte znovu.",
  "work.title": "Moje řešení",
  "work.uploading": "Nahrávám soubor {{current}} z {{count}}",
  "work.closed": "Neodevzdáno. Uložený koncept je jen ke čtení.",
  "work.unavailable": "Koncept už není dostupný.",
  "work.permission": "K odevzdání s přílohami potřebujete oprávnění k nahrávání souborů.",
  "work.hint": "Koncept si můžete uložit a pokračovat později. Učiteli jej předáte až odevzdáním.",
  "work.saved": "Koncept uložen:",
  "work.save": "Uložit koncept",
} as const;

export const en = {
  "work.resendFiles": "Revise your work and reattach any required files.",
  "work.title": "My work",
  "work.uploading": "Uploading file {{current}} of {{count}}",
  "work.closed": "Not submitted. Your saved draft is read-only.",
  "work.unavailable": "This draft is no longer available.",
  "work.permission": "You need permission to upload files to submit work with attachments.",
  "work.hint":
    "Save a draft and continue later. Your teacher receives the work when you submit it.",
  "work.saved": "Draft saved:",
  "work.save": "Save draft",
} satisfies MessageShape<typeof cs>;
