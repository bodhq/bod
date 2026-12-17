import type { MessageShape } from "@bod/core";

export const cs = {
  "overview.title": "Přehled učeben",
  "overview.failed": "Učebny se nepodařilo načíst",
  "overview.loading": "Připravuji přehled učeben…",
  "overview.create": "Nová učebna",
  "overview.summary": "Souhrn učeben",
  "overview.activeCount": "Aktivních: {{count}}",
  "overview.byType": "Počet učeben podle typu",
  "overview.search": "Najít učebnu",
  "overview.searchHint": "Název nebo číslo…",
  "overview.type": "Typ prostoru",
  "overview.capacity": "Kapacita alespoň",
  "overview.allTypes": "Všechny typy",
  "overview.anyCapacity": "Libovolná",
  "overview.noMatch": "Tomuto výběru neodpovídá žádná učebna",
  "overview.noMatchHint": "Upravte hledání, typ nebo požadovanou kapacitu.",
} as const;

export const en = {
  "overview.title": "Room overview",
  "overview.failed": "Could not load rooms",
  "overview.loading": "Loading room overview…",
  "overview.create": "New room",
  "overview.summary": "Room summary",
  "overview.activeCount": "Active: {{count}}",
  "overview.byType": "Rooms by type",
  "overview.search": "Find a room",
  "overview.searchHint": "Name or number…",
  "overview.type": "Room type",
  "overview.capacity": "Minimum capacity",
  "overview.allTypes": "All types",
  "overview.anyCapacity": "Any capacity",
  "overview.noMatch": "No rooms match your filters",
  "overview.noMatchHint": "Change your search, type or minimum capacity.",
} satisfies MessageShape<typeof cs>;
