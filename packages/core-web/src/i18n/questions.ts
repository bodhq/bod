import type { MessageShape } from "./catalog";

export const cs = {
  "questions.add": "Přidat otázku",
  "questions.correct": "Označit možnost {{number}} jako správnou",
  "questions.removeOption": "Odebrat možnost {{number}}",
  "questions.optionLimit": "Použijte nejvýše {{count}} možností po 1 000 znacích.",
  "questions.delete": "Odebrat otázku",
  "questions.incomplete": "Nedokončená otázka",
  "questions.question": "Otázka {{number}}",
  "questions.up": "Přesunout výš",
  "questions.down": "Přesunout níž",
  "questions.duplicate": "Duplikovat otázku",
  "questions.option": "Možnost {{number}}",
  "questions.extra": "Přidat možnost",
  "questions.unique": "Každá možnost musí mít jiný název.",
} as const;

export const en = {
  "questions.add": "Add question",
  "questions.correct": "Mark option {{number}} as correct",
  "questions.removeOption": "Remove option {{number}}",
  "questions.optionLimit": "Use up to {{count}} options with 1,000 characters each.",
  "questions.delete": "Remove question",
  "questions.incomplete": "Incomplete question",
  "questions.question": "Question {{number}}",
  "questions.up": "Move up",
  "questions.down": "Move down",
  "questions.duplicate": "Duplicate question",
  "questions.option": "Option {{number}}",
  "questions.extra": "Add option",
  "questions.unique": "Give each option a different name.",
} satisfies MessageShape<typeof cs>;
