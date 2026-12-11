import type { MessageShape } from "@bod/core";
export const noticeCs = {
  "notice.noRecordedHours": "Skutečné absence se k oznámení připojí po zapsání výuky.",
  "notice.create": "Oznámit budoucí absenci",
  "notice.submit": "Odeslat oznámení",
  "notice.hint":
    "Oznamte nepřítomnost předem. Po zapsání výuky se k oznámení připojí skutečné absence; o jejich omluvení rozhoduje škola.",
  "notice.starts": "Nepřítomnost od",
  "notice.ends": "Nepřítomnost do",
  "notice.period": "Předem oznámené období",
  "notice.close": "Uzavřít oznámení",
  "notice.closeHint":
    "Uzavření ukončí zpracování oznámení. Rozhodnutí o skutečných absencích zůstanou zachovaná.",
  "notice.closeWaiting":
    "Oznámení lze uzavřít až po skončení jeho období a vyřízení navázaných skutečných absencí.",
};
export const noticeEn = {
  "notice.noRecordedHours": "Recorded absences will be linked after teaching is entered.",
  "notice.create": "Announce a future absence",
  "notice.submit": "Send notice",
  "notice.hint":
    "Announce an absence in advance. Recorded absences will be linked after teaching is entered; the school decides whether to excuse them.",
  "notice.starts": "Absent from",
  "notice.ends": "Absent until",
  "notice.period": "Announced period",
  "notice.close": "Close absence notice",
  "notice.closeHint":
    "Closing finishes the notice workflow. Decisions about recorded absences remain unchanged.",
  "notice.closeWaiting":
    "The notice can be closed after its period ends and all linked recorded absences are resolved.",
} satisfies MessageShape<typeof noticeCs>;
