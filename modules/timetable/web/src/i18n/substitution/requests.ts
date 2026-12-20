import type { MessageShape } from "@bod/core";

export const cs = {
  "requests.back": "Zpět na hodiny",
  "requests.sent": "Podané požadavky",
  "requests.title": "Moje požadavky",
  "requests.new": "Navrhnout změnu",
  "requests.approvalHint":
    "Vyberte hodinu, kterou chcete přesunout nebo zrušit. Změnu musí škola schválit.",
  "requests.historyHint":
    "Podané požadavky a jejich vyřízení. Nevyřízený požadavek můžete stáhnout.",
  "requests.kind": "Co potřebujete změnit",
  "requests.move": "Změnit termín",
  "requests.cancelLesson": "Zrušit hodinu",
  "requests.changedLesson":
    "Tato hodina už byla změněna. Další přesun by mohl přepsat suplování nebo učebnu. O nový termín požádejte správce rozvrhu. Zde můžete požádat o zrušení hodiny.",
  "requests.submitCancellation": "Požádat o zrušení hodiny",
  "requests.reason": "Důvod změny",
  "requests.date": "Nové datum",
  "requests.period": "Nová hodina",
  "requests.choosePeriod": "Vyberte jiné datum nebo hodinu.",
  "requests.noPeriods": "Pro tento rozvrh není k dispozici zvonění.",
  "requests.approval": "Rozvrh se změní až po schválení požadavku.",
  "requests.search": "Hledat předmět, třídu nebo učebnu",
  "requests.noMatch": "Hledání neodpovídá žádná hodina",
  "requests.submit": "Odeslat ke schválení",
  "requests.invalid": "Vyplňte důvod a vyberte jiný termín nebo zrušení hodiny.",
  "requests.noLessons": "V tomto období nemáte hodiny, ke kterým lze podat požadavek.",
  "requests.empty": "Zatím nemáte žádné požadavky",
  "requests.withdraw": "Stáhnout požadavek",
  "requests.withdrawHint":
    "Požadavek se stáhne z vyřizování. Rozvrh zůstane beze změny a historie požadavku se zachová.",
} as const;

export const en = {
  "requests.back": "Back to lessons",
  "requests.sent": "Submitted requests",
  "requests.title": "My requests",
  "requests.new": "Propose a change",
  "requests.approvalHint": "Select a lesson to move or cancel. The school must approve the change.",
  "requests.historyHint":
    "Your submitted requests and decisions. You can withdraw a pending request.",
  "requests.kind": "What needs to change",
  "requests.move": "Reschedule lesson",
  "requests.cancelLesson": "Cancel lesson",
  "requests.changedLesson":
    "This lesson has already changed. Moving it again could reset the substitute teacher or room. Contact the timetable manager to reschedule. You can request a cancellation here.",
  "requests.submitCancellation": "Request cancellation",
  "requests.reason": "Reason for the change",
  "requests.date": "New date",
  "requests.period": "New period",
  "requests.choosePeriod": "Choose a different date or period.",
  "requests.noPeriods": "There are no bell times for this timetable.",
  "requests.approval": "The timetable will change only after approval.",
  "requests.search": "Find a subject, class or room",
  "requests.noMatch": "No matching lessons",
  "requests.submit": "Submit for approval",
  "requests.invalid": "Enter a reason and select another time or cancel the lesson.",
  "requests.noLessons": "There are no lessons available for a change request in this period.",
  "requests.empty": "You have no requests yet",
  "requests.withdraw": "Withdraw request",
  "requests.withdrawHint":
    "The request will be withdrawn from review. The timetable stays unchanged and the request history is preserved.",
} satisfies MessageShape<typeof cs>;
