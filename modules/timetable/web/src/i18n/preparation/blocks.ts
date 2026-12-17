import type { MessageShape } from "@bod/core";

export const cs = {
  "blocks.hint":
    "Vyberte výuky, které mají probíhat současně. Název a všechny členy uložíte jedním potvrzením.",
  "blocks.invalid": "Zadejte název a vyberte alespoň dvě výuky.",
  "blocks.empty": "V tomto týdnu není nastavený souběh",
  "blocks.optional": "Souběh přidejte, pokud mají různé skupiny výuku ve stejnou dobu.",
  "blocks.name": "Název souběhu",
  "blocks.edit": "Upravit souběh",
  "blocks.save": "Uložit souběh",
  "blocks.selected": "Vybrané výuky: {{count}}",
  "blocks.occupied": "Už je v jiném souběhu tohoto týdne",
  "blocks.remove": "Odstranit souběh",
  "blocks.removeHint":
    "Zruší se propojení výuk do tohoto souběhu. Samotné úvazky ani jejich umístění se nesmažou.",
} as const;

export const en = {
  "blocks.hint":
    "Select teaching that must take place at the same time. Save the name and all members in one action.",
  "blocks.invalid": "Enter a name and select at least two assignments.",
  "blocks.empty": "No linked teaching in this cycle week",
  "blocks.optional": "Create a block when different groups must be taught at the same time.",
  "blocks.name": "Block name",
  "blocks.edit": "Edit teaching block",
  "blocks.save": "Save teaching block",
  "blocks.selected": "Selected assignments: {{count}}",
  "blocks.occupied": "Already linked to another block in this cycle week",
  "blocks.remove": "Remove teaching block",
  "blocks.removeHint":
    "This removes the links within the block. The teaching assignments and their placements are kept.",
} satisfies MessageShape<typeof cs>;
