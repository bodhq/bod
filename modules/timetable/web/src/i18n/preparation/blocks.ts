import type { MessageShape } from "@bod/core";

export const cs = {
  "blocks.noneSelected": "Zatím není vybraná žádná výuka",
  "blocks.oneMore": "Vyberte ještě alespoň jednu výuku.",
  "blocks.needName": "Doplňte název souběhu.",
  "blocks.limit": "V jednom souběhu může být nejvýše {{count}} úvazků.",
  "blocks.hint": "Pro týden {{code}} vyberte alespoň dvě výuky, které musí začínat současně.",
  "blocks.invalid": "Zadejte název a vyberte alespoň dvě výuky.",
  "blocks.example": "Například jedna skupina má angličtinu a druhá ve stejnou dobu němčinu.",
  "blocks.empty": "V tomto týdnu není nastavený souběh",
  "blocks.optional": "Souběh přidejte, pokud mají různé skupiny výuku ve stejnou dobu.",
  "blocks.name": "Název souběhu",
  "blocks.edit": "Upravit souběh",
  "blocks.save": "Uložit souběh",
  "blocks.assignments": "Všechny úvazky",
  "blocks.selected": "Vybrané ({{count}})",
  "blocks.occupied": "Už je v jiném souběhu tohoto týdne",
  "blocks.remove": "Odstranit souběh",
  "blocks.removeHint":
    "Zruší se propojení výuk do tohoto souběhu. Samotné úvazky ani jejich umístění se nesmažou.",
} as const;

export const en = {
  "blocks.noneSelected": "No assignments selected yet",
  "blocks.oneMore": "Select at least one more assignment.",
  "blocks.needName": "Enter a name for the block.",
  "blocks.limit": "A block can contain up to {{count}} assignments.",
  "blocks.hint": "Select at least two lessons that must start together in week {{code}}.",
  "blocks.invalid": "Enter a name and select at least two assignments.",
  "blocks.example": "For example, one group studies English while another studies German.",
  "blocks.empty": "No linked teaching in this cycle week",
  "blocks.optional": "Create a block when different groups must be taught at the same time.",
  "blocks.name": "Block name",
  "blocks.edit": "Edit teaching block",
  "blocks.save": "Save teaching block",
  "blocks.assignments": "All assignments",
  "blocks.selected": "Selected ({{count}})",
  "blocks.occupied": "Already linked to another block in this cycle week",
  "blocks.remove": "Remove teaching block",
  "blocks.removeHint":
    "This removes the links within the block. The teaching assignments and their placements are kept.",
} satisfies MessageShape<typeof cs>;
