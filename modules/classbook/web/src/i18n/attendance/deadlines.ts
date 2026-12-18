import type { MessageShape } from "@bod/core";

export const cs = {
  "deadline.remind": "Připomenout absenci",
  "deadline.forLesson": "Připomínky pro {{subject}}, {{date}}",
  "deadline.noRecipients": "Nikdo s právem podat omluvenku nemá aktivní účet.",
  "deadline.account": "Účet končící na {{id}}",
  "deadline.send": "Odeslat připomínku",
  "deadline.resend": "Připomenout znovu",
  "deadline.sent": "Odesláno",
  "deadline.read": "Přečteno",
  "deadline.unsent": "Zatím neodesláno",
  "deadline.confirm":
    "{{student}}. {{lesson}}. Příjemce upozornění bude {{name}}. Stav omluvení se nezmění.",
  "deadline.overdue": "Po lhůtě",
  "deadline.late_submission": "Podáno po lhůtě",
  "deadline.reminder_due": "K připomenutí",
  "deadline.escalation_due": "K předání k řešení",
  "deadline.rangeLimit": "Pro kontrolu lhůt vyberte nejvýše 366 dní.",
  "deadline.hint":
    "Lhůty a podklady pro připomenutí určuje platné pravidlo školy. Neznamenají odeslanou zprávu ani automatické označení neomluvené absence.",
  "deadline.at": "Lhůta pro podání",
  "deadline.submitted": "Skutečně podáno",
  "deadline.reminder": "Termín připomenutí",
  "deadline.escalation": "Termín předání k řešení",
  "deadline.noRule": "Pro tuto hodinu není stanovená lhůta.",
  "deadline.noticeSource": "Čas podání vychází z předem oznámené absence.",
  "deadline.itemSource": "Čas podání vychází z omluvenky pro tuto hodinu.",
  "deadline.readOnly": "Zobrazené hodiny můžete číst. K rozhodnutí nemáte pověření.",
  "deadline.uncertain":
    "Výsledek rozhodnutí není ověřený. Ověření nejdřív načte aktuální stav. Původní změnu zopakuje jen při nezměněných revizích hodin.",
  "deadline.verifiedResult": "Aktuální docházka odpovídá zvolenému rozhodnutí.",
  "deadline.unavailableResult":
    "Některé z vybraných hodin nelze načíst. Výsledek nelze bezpečně ověřit.",
  "deadline.changedResult":
    "Docházka se změnila jinak než podle tohoto rozhodnutí. Zavřete ověřování a vyberte hodiny z aktuálního přehledu.",
  "deadline.unexcusedHint":
    "Neomluvenou absenci označujete výslovně. Samotné uplynutí lhůty ji takto neoznačí.",
} as const;

export const en = {
  "deadline.remind": "Remind about absence",
  "deadline.forLesson": "Reminders for {{subject}}, {{date}}",
  "deadline.noRecipients": "No one allowed to submit an excuse has an active account.",
  "deadline.account": "Account ending in {{id}}",
  "deadline.send": "Send reminder",
  "deadline.resend": "Send again",
  "deadline.sent": "Sent",
  "deadline.read": "Read",
  "deadline.unsent": "Not sent yet",
  "deadline.confirm":
    "{{student}}. {{lesson}}. The recipient will be {{name}}. The absence status will stay the same.",
  "deadline.overdue": "Overdue",
  "deadline.late_submission": "Submitted late",
  "deadline.reminder_due": "Reminder needed",
  "deadline.escalation_due": "Escalation needed",
  "deadline.rangeLimit": "Select up to 366 days when checking deadlines.",
  "deadline.hint":
    "The applicable school rule determines deadlines and reminder dates. These do not confirm a sent message or automatically mark absence as unexcused.",
  "deadline.at": "Submission deadline",
  "deadline.submitted": "Actually submitted",
  "deadline.reminder": "Reminder date",
  "deadline.escalation": "Escalation date",
  "deadline.noRule": "No submission deadline is set for this lesson.",
  "deadline.noticeSource": "The submission time comes from an advance absence notice.",
  "deadline.itemSource": "The submission time comes from an excuse note for this lesson.",
  "deadline.readOnly": "You can view these lessons but are not authorized to decide them.",
  "deadline.uncertain":
    "The decision result is unverified. Verification reads the current state first and retries the original change only if lesson revisions remain unchanged.",
  "deadline.verifiedResult": "The current attendance matches the selected decision.",
  "deadline.unavailableResult":
    "Some selected lessons cannot be read. The result cannot be safely verified.",
  "deadline.changedResult":
    "Attendance changed differently from this decision. Close verification and select lessons from the current overview.",
  "deadline.unexcusedHint":
    "You are explicitly marking absence as unexcused. Passing the deadline does not do this automatically.",
} satisfies MessageShape<typeof cs>;
