import type { MessageShape } from "@bod/core";

export const cs = {
  "host.catalog": "Přehled",
  "host.withCompleted": "Včetně ukončených",
  "host.title": "Vedení živé aktivity",
  "host.findBy": "Hledat aktivity podle",
  "host.lesson": "Hodina",
  "host.channel": "Kanál",
  "host.selectContext": "Nejprve vyberte hodinu nebo kanál",
  "host.noSessions": "Pro tento výběr nejsou dostupné živé aktivity",
  "host.refresh": "Obnovit seznam",
  "host.created": "Vytvořeno",
  "host.responses": "Účast a odpovědi",
  "host.currentQuestion": "Právě řešená otázka",
  "host.questionProgress": "{{current}} z {{total}}",
  "host.progressHint":
    "Otevřete otázku, uzavřete odpovídání a poté odhalte výsledek. Po poslední otázce aktivitu ukončete.",
  "host.participants": "Připojení žáci",
  "host.hideParticipants": "Skrýt připojené žáky",
  "host.noParticipants": "Zatím se nikdo nepřipojil",
  "host.joined": "Připojení: ",
  "host.duration": "Čas na odpověď v sekundách",
  "host.firstQuestion": "Otevřít první otázku",
  "host.changed": "Stav aktivity se mezitím změnil. Vraťte se k přehledu a zvolte aktuální krok.",
  "host.action.start": "Zahájit aktivitu",
  "host.action.open": "Otevřít další otázku",
  "host.action.close": "Uzavřít odpovídání",
  "host.action.reveal": "Odhalit výsledek",
  "host.action.finish": "Ukončit aktivitu",
  "host.action.code": "Získat připojovací kód",
  "host.hint.start": "Zahájíte aktivitu. Žáci počkají, než otevřete první otázku.",
  "host.hint.open":
    "Otevřete následující otázku všem připojeným žákům na zvolený čas. Správnou odpověď zpřístupníte až odhalením výsledku.",
  "host.hint.close":
    "Ukončíte příjem odpovědí na právě otevřenou otázku. Výsledek můžete odhalit v dalším kroku.",
  "host.hint.reveal":
    "Zpřístupníte výsledek právě uzavřené otázky účastníkům i společnému přehledu.",
  "host.hint.finish":
    "Aktivitu trvale ukončíte. Další odpovědi ani nové připojení již nebudou možné.",
  "host.hint.code": "Kód umožní připojení pouze žákům, kterým je tato aktivita určená.",
} as const;

export const en = {
  "host.catalog": "Overview",
  "host.withCompleted": "Include completed",
  "host.title": "Host live activity",
  "host.findBy": "Find activities by",
  "host.lesson": "Lesson",
  "host.channel": "Channel",
  "host.selectContext": "Choose a lesson or channel first",
  "host.noSessions": "No live activities are available for this selection",
  "host.refresh": "Refresh list",
  "host.created": "Created",
  "host.responses": "Participation and answers",
  "host.currentQuestion": "Current question",
  "host.questionProgress": "{{current}} of {{total}}",
  "host.progressHint":
    "Open a question, close answering, then reveal the result. Finish the activity after the last question.",
  "host.participants": "Connected students",
  "host.hideParticipants": "Hide connected students",
  "host.noParticipants": "No one has joined yet",
  "host.joined": "Joined: ",
  "host.duration": "Answer time in seconds",
  "host.firstQuestion": "Open first question",
  "host.changed":
    "The activity state has changed. Return to the overview and choose the current step.",
  "host.action.start": "Start activity",
  "host.action.open": "Open next question",
  "host.action.close": "Close answering",
  "host.action.reveal": "Reveal result",
  "host.action.finish": "Finish activity",
  "host.action.code": "Get join code",
  "host.hint.start": "Start the activity. Students will wait for you to open the first question.",
  "host.hint.open":
    "Open the next question to all connected students for the selected duration. The correct answer becomes visible when you reveal the result.",
  "host.hint.close":
    "Stop accepting answers to the current question. You can reveal the result in the next step.",
  "host.hint.reveal":
    "Make the closed question's result visible to participants and the shared overview.",
  "host.hint.finish":
    "Permanently finish this activity. No further answers or new participants will be accepted.",
  "host.hint.code": "Only students assigned to this activity can use the join code.",
} satisfies MessageShape<typeof cs>;
