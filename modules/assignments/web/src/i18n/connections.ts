import type { MessageShape } from "@bod/core";

export const cs = {
  "connections.title": "Hodina a komunikace",
  "connections.hint": "Vazby připravíte před zveřejněním zadání. Později je nelze změnit.",
  "connections.lesson": "Konkrétní hodina",
  "connections.lessonLinked": "Zadání má navázanou konkrétní hodinu",
  "connections.noLesson": "Zadání není navázané na konkrétní hodinu",
  "connections.linkLesson": "Přiřadit k hodině",
  "connections.lessonHint":
    "Vyberte den a dostupnou hodinu stejného předmětu a skupiny. Vazbu ověří server před uložením.",
  "connections.day": "Den výuky",
  "connections.chooseLesson": "Vyberte hodinu",
  "connections.noLessons": "V tomto dni nemáte dostupnou odpovídající hodinu",
  "connections.channel": "Komunikační kanál",
  "connections.channelLinked": "Zadání má navázaný komunikační kanál",
  "connections.noChannel": "Zadání není navázané na komunikační kanál",
  "connections.linkChannel": "Přiřadit kanál",
  "connections.channelHint":
    "Vyberte přístupný kanál s právem psát. Tým musí odpovídat výuce nebo být společným projektovým týmem.",
  "connections.team": "Tým",
  "connections.chooseTeam": "Vyberte tým",
  "connections.noTeams": "Žádný dostupný tým pro toto zadání",
  "connections.chooseChannel": "Vyberte kanál",
  "connections.noChannels": "V tomto týmu nemáte dostupný kanál s právem psát",
} as const;

export const en = {
  "connections.title": "Lesson and communication",
  "connections.hint":
    "Set links before publishing the assignment. They cannot be changed afterwards.",
  "connections.lesson": "Specific lesson",
  "connections.lessonLinked": "This assignment is linked to a specific lesson",
  "connections.noLesson": "This assignment is not linked to a specific lesson",
  "connections.linkLesson": "Link to lesson",
  "connections.lessonHint":
    "Choose a day and an available lesson for the same subject and group. The server validates the link before saving.",
  "connections.day": "Teaching date",
  "connections.chooseLesson": "Select a lesson",
  "connections.noLessons": "No matching lessons are available to you on this date",
  "connections.channel": "Communication channel",
  "connections.channelLinked": "This assignment is linked to a communication channel",
  "connections.noChannel": "This assignment is not linked to a communication channel",
  "connections.linkChannel": "Link channel",
  "connections.channelHint":
    "Choose an accessible channel you can write to. The team must match the teaching context or be a shared project team.",
  "connections.team": "Team",
  "connections.chooseTeam": "Select a team",
  "connections.noTeams": "No accessible teams for this assignment",
  "connections.chooseChannel": "Select a channel",
  "connections.noChannels": "No writable channels are available to you in this team",
} satisfies MessageShape<typeof cs>;
