import type { Row } from "@bod/core";

import { standaloneLabel } from "@bod/core";

// pro nacitani i hotove platno pouzij stejne dny, zkratky a zvoneni.
export function canvasGrid(days: readonly string[], slots: readonly Row[], language?: string) {
  const short = new Intl.DateTimeFormat(language, { weekday: "short", timeZone: "UTC" });
  return {
    days: days.map((label, index) => ({
      id: String(index + 1),
      label: standaloneLabel(label, language),
      shortLabel: standaloneLabel(short.format(new Date(Date.UTC(2024, 0, index + 1))), language),
    })),
    periods: slots.map((slot) => ({
      id: String(slot.id),
      position: Number(slot.position),
      start: String(slot.start_time).slice(0, 5),
      end: String(slot.end_time).slice(0, 5),
    })),
  };
}
