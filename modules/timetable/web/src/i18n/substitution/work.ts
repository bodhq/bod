import type { MessageShape } from "@bod/core";

export const cs = {
  "work.title": "Co je potřeba vyřešit",
  "work.summary":
    "Nedostupní učitelé a učebny ({{unavailable}}), dotčená mimořádná výuka ({{extras}})",
  "work.extras": "Dotčená mimořádná výuka",
  "work.unavailable": "Nedostupní učitelé a učebny",
  "work.reviewExtra": "Posoudit mimořádnou výuku",
  "work.teacher_unavailable": "Učitel není dostupný",
  "work.room_unavailable": "Učebna není dostupná",
  "work.teacher": "Nepřítomnost učitele",
  "work.room": "Nedostupnost učebny",
} as const;

export const en = {
  "work.title": "Needs attention",
  "work.summary":
    "Unavailable teachers and rooms ({{unavailable}}), affected extra lessons ({{extras}})",
  "work.extras": "Affected extra teaching",
  "work.unavailable": "Unavailable teachers and rooms",
  "work.reviewExtra": "Review extra teaching",
  "work.teacher_unavailable": "Teacher unavailable",
  "work.room_unavailable": "Room unavailable",
  "work.teacher": "Teacher absence",
  "work.room": "Room unavailable",
} satisfies MessageShape<typeof cs>;
