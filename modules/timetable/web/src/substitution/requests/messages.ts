import type { MessageShape } from "@bod/core";
export const requestCs = {
  "requests.title": "Moje požadavky",
  "requests.new": "Navrhnout změnu",
  "requests.approvalHint":
    "Vyberte vlastní hodinu a popište změnu. Požadavek vyřídí pověřená osoba; odeslání samo rozvrh nemění.",
  "requests.historyHint":
    "Podané požadavky a jejich vyřízení. Nevyřízený požadavek můžete stáhnout.",
  "requests.kind": "Co potřebujete změnit",
  "requests.move": "Změnit termín",
  "requests.cancelLesson": "Zrušit hodinu",
  "requests.reason": "Důvod změny",
  "requests.date": "Nové datum",
  "requests.period": "Nová hodina",
  "requests.choosePeriod": "Vyberte hodinu",
  "requests.submit": "Odeslat ke schválení",
  "requests.invalid": "Vyplňte důvod a vyberte jiný termín nebo zrušení hodiny.",
  "requests.noLessons": "V tomto období nemáte hodiny, ke kterým lze podat požadavek.",
  "requests.empty": "Zatím nemáte žádné požadavky",
  "requests.withdraw": "Stáhnout požadavek",
  "requests.withdrawHint":
    "Požadavek se stáhne z vyřizování. Rozvrh zůstane beze změny a historie požadavku se zachová.",
} as const;
export const requestEn = {
  "requests.title": "My requests",
  "requests.new": "Propose a change",
  "requests.approvalHint":
    "Select your own lesson and describe the change. An authorized staff member will review it; submitting a request does not change the timetable.",
  "requests.historyHint":
    "Your submitted requests and decisions. You can withdraw a pending request.",
  "requests.kind": "What needs to change",
  "requests.move": "Reschedule lesson",
  "requests.cancelLesson": "Cancel lesson",
  "requests.reason": "Reason for the change",
  "requests.date": "New date",
  "requests.period": "New period",
  "requests.choosePeriod": "Choose a period",
  "requests.submit": "Submit for approval",
  "requests.invalid": "Enter a reason and select another time or cancel the lesson.",
  "requests.noLessons": "There are no lessons available for a change request in this period.",
  "requests.empty": "You have no requests yet",
  "requests.withdraw": "Withdraw request",
  "requests.withdrawHint":
    "The request will be withdrawn from review. The timetable stays unchanged and the request history is preserved.",
} satisfies MessageShape<typeof requestCs>;
