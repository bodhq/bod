import type { MessageShape } from "@bod/core";
export const workCs = {
  "work.title": "Co je potřeba vyřešit",
  "work.hint": "Výuka dotčená nepřítomností učitele nebo nedostupností učebny ve vybraném období.",
  "work.lessons": "Běžné hodiny bez náhrady",
  "work.extras": "Dotčená mimořádná výuka",
  "work.unavailable": "Nedostupní učitelé a učebny",
  "work.clear": "Žádná výuka nečeká na zajištění náhrady.",
  "work.reviewExtra": "Posoudit mimořádnou výuku",
  "work.teacher_unavailable": "Učitel není dostupný",
  "work.room_unavailable": "Učebna není dostupná",
  "work.teacher": "Nepřítomnost učitele",
  "work.room": "Nedostupnost učebny",
};
export const workEn = {
  "work.title": "Needs attention",
  "work.hint": "Teaching affected by teacher or room unavailability during the selected period.",
  "work.lessons": "Regular lessons without cover",
  "work.extras": "Affected extra teaching",
  "work.unavailable": "Unavailable teachers and rooms",
  "work.clear": "No teaching is waiting for cover.",
  "work.reviewExtra": "Review extra teaching",
  "work.teacher_unavailable": "Teacher unavailable",
  "work.room_unavailable": "Room unavailable",
  "work.teacher": "Teacher absence",
  "work.room": "Room unavailable",
} satisfies MessageShape<typeof workCs>;
