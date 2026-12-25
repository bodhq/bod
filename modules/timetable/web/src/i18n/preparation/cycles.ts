import type { MessageShape } from "@bod/core";

export const cs = {
  "cycle.calendarHint":
    "Uložením připravíme i kalendář výuky. Ruční výjimky v kalendáři zůstanou zachované.",
  "cycle.sequenceTitle": "Poskládejte opakování",
  "cycle.duration_one": "Délka opakování: {{count}} týden",
  "cycle.duration_few": "Délka opakování: {{count}} týdny",
  "cycle.duration_other": "Délka opakování: {{count}} týdnů",
  "cycle.step.pattern": "Způsob střídání",
  "cycle.step.repeat": "Opakování a začátek",
  "cycle.continueGroups": "Pokračovat ke skupinám",
  "cycle.continueLoads": "Pokračovat k úvazkům",
  "cycle.saveToLoads": "Uložit a pokračovat k úvazkům",
  "cycle.save": "Uložit opakování",
  "cycle.saveAndContinue": "Uložit a pokračovat ke skupinám",
  "cycle.startTitle": "Je výuka každý týden stejná?",
  "cycle.startHint":
    "Vyberte běžný režim školy. Potom zkontrolujete opakování a první týden. Složitější střídání můžete upravit v následujícím kroku.",
  "cycle.weekly": "Každý týden stejný rozvrh",
  "cycle.alternating": "Střídání týdnů A/B",
  "cycle.prepare": "Připravit týdny výuky",
  "cycle.prepareError": "Týdny se nepodařilo připravit. Zkuste pokračovat znovu.",
} as const;

export const en = {
  "cycle.continueLoads": "Continue to assignments",
  "cycle.saveToLoads": "Save and continue to assignments",
  "cycle.calendarHint":
    "Saving also prepares the teaching calendar. Manual calendar overrides are preserved.",
  "cycle.sequenceTitle": "Arrange the sequence",
  "cycle.duration_one": "Cycle length: {{count}} week",
  "cycle.duration_few": "Cycle length: {{count}} weeks",
  "cycle.duration_other": "Cycle length: {{count}} weeks",
  "cycle.step.pattern": "Weekly pattern",
  "cycle.step.repeat": "Sequence and start",
  "cycle.continueGroups": "Continue to groups",
  "cycle.save": "Save rotation",
  "cycle.saveAndContinue": "Save and continue to groups",
  "cycle.startTitle": "Is teaching the same every week?",
  "cycle.startHint":
    "Choose your school’s usual pattern. Then review the rotation and first week. You can adjust more complex rotations in the next step.",
  "cycle.weekly": "The same timetable every week",
  "cycle.alternating": "Alternating weeks A/B",
  "cycle.prepare": "Prepare teaching weeks",
  "cycle.prepareError": "Could not prepare the weeks. Try continuing again.",
} satisfies MessageShape<typeof cs>;
