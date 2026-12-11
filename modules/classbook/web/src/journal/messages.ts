import type { MessageShape } from "@bod/core";

export const journalCs = {
  "journal.taughtBy": "Vyučující: {{name}}",
  "journal.awaitingTeacher": "Vyučující tuto hodinu ještě nezapsal.",
  "journal.scope": "Zobrazená výuka",
  "journal.ownLessons": "Moje hodiny",
  "journal.schoolLessons": "Výuka školy",
  "journal.allOwnGroups": "Všechny moje třídy",
  "journal.lessons": "Hodiny dne",
  "journal.lessonCount": "Počet hodin: {{count}}",
  "journal.lessonOption": "{{period}}, {{subject}}, {{group}}, {{status}}",
  "journal.progress": "Podepsané zápisy: {{completed}} z {{total}}",
  "journal.remaining": "K zápisu: {{count}}",
} as const;

export const journalEn = {
  "journal.taughtBy": "Teacher: {{name}}",
  "journal.awaitingTeacher": "The teacher has not recorded this lesson yet.",
  "journal.scope": "Teaching scope",
  "journal.ownLessons": "My lessons",
  "journal.schoolLessons": "School lessons",
  "journal.allOwnGroups": "All my classes",
  "journal.lessons": "Lessons today",
  "journal.lessonCount": "Lessons: {{count}}",
  "journal.lessonOption": "{{period}}, {{subject}}, {{group}}, {{status}}",
  "journal.progress": "Signed records: {{completed}} of {{total}}",
  "journal.remaining": "To record: {{count}}",
} satisfies MessageShape<typeof journalCs>;
