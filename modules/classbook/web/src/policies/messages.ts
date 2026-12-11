import type { MessageShape } from "@bod/core";
export const policyCs = {
  "policy.title": "Lhůty omlouvání",
  "policy.hint":
    "Lhůta se počítá v kalendářních dnech od konce hodiny podle časového pásma pravidla. Její překročení samo neoznačí absenci jako neomluvenou.",
  "policy.empty": "Lhůta omlouvání zatím není nastavena",
  "policy.create": "Nastavit nové pravidlo",
  "policy.versionHint":
    "Vznikne nová verze od zvoleného dne. Historie zůstane zachovaná. Připomenutí a předání k řešení jsou pouze časové podklady, nikoli potvrzení o odeslané zprávě.",
  "policy.from": "Účinné od",
  "policy.enabled": "Uplatňovat lhůtu omlouvání",
  "policy.days": "Lhůta pro podání (kalendářní dny)",
  "policy.reminder": "Připomenout před uplynutím (dny)",
  "policy.escalation": "Předat k řešení po uplynutí (dny)",
  "policy.optional": "Prázdné pole tuto možnost vypne.",
  "policy.enabledValue": "Lhůta je zapnutá",
  "policy.disabledValue": "Lhůta je vypnutá",
  "policy.daysValue": "Lhůta: {{count}} kalendářních dnů",
  "policy.reminderValue": "Připomenutí: {{count}} dnů před uplynutím",
  "policy.escalationValue": "Předání k řešení: {{count}} dnů po uplynutí",
  "policy.timezone": "Časové pásmo: {{zone}}",
  "policy.version": "Verze {{version}}",
  "policy.future": "Naplánované pravidlo",
};
export const policyEn = {
  "policy.title": "Absence deadlines",
  "policy.hint":
    "The deadline uses calendar days from the lesson's end in the rule's time zone. Passing it does not automatically mark an absence as unexcused.",
  "policy.empty": "No absence deadline configured yet",
  "policy.create": "Set a new rule",
  "policy.versionHint":
    "A new version will take effect on the selected date. History is preserved. Reminder and escalation dates do not confirm that a message was sent.",
  "policy.from": "Effective from",
  "policy.enabled": "Apply an absence submission deadline",
  "policy.days": "Submission deadline (calendar days)",
  "policy.reminder": "Remind before deadline (days)",
  "policy.escalation": "Escalate after deadline (days)",
  "policy.optional": "Leave empty to disable this option.",
  "policy.enabledValue": "Deadline enabled",
  "policy.disabledValue": "Deadline disabled",
  "policy.daysValue": "Deadline: {{count}} calendar days",
  "policy.reminderValue": "Reminder: {{count}} days before deadline",
  "policy.escalationValue": "Escalation: {{count}} days after deadline",
  "policy.timezone": "Time zone: {{zone}}",
  "policy.version": "Version {{version}}",
  "policy.future": "Scheduled rule",
} satisfies MessageShape<typeof policyCs>;
