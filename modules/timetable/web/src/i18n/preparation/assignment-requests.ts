import type { MessageShape } from "@bod/core";

export const cs = {
  "assignmentRequests.title": "Žádosti o výuku",
  "assignmentRequests.nextYear": "Příští školní rok",
  "assignmentRequests.hint":
    "Požadavky učitelů na pokračování výuky skupiny v příštím školním roce. Schválení žádosti samo nevytvoří úvazek ani nezmění rozvrh.",
  "assignmentRequests.create": "Požádat o výuku",
  "assignmentRequests.empty": "Zatím žádné žádosti o výuku",
  "assignmentRequests.dates": "Období požadované výuky",
  "assignmentRequests.note": "Zdůvodnění žádosti",
  "assignmentRequests.decisionNote": "Poznámka k rozhodnutí",
  "assignmentRequests.choose": "Vyberte výuku",
  "assignmentRequests.course": "Skupina, předmět a příští školní rok",
  "assignmentRequests.none": "Pro příští školní rok zatím nemáte výuku, o kterou lze požádat.",
  "assignmentRequests.outsideYear": "Vyberte období v rámci zvoleného školního roku.",
  "assignmentRequests.approve": "Schválit žádost",
  "assignmentRequests.reject": "Zamítnout žádost",
  "assignmentRequests.withdraw": "Stáhnout žádost",
  "assignmentRequests.proposed": "Čeká na posouzení",
  "assignmentRequests.approved": "Schváleno",
  "assignmentRequests.rejected": "Zamítnuto",
  "assignmentRequests.withdrawn": "Staženo",
  "assignmentRequests.unknown": "Nedostupný údaj ({{id}})",
} as const;

export const en = {
  "assignmentRequests.title": "Teaching requests",
  "assignmentRequests.nextYear": "Next school year",
  "assignmentRequests.hint":
    "Teachers can request to continue teaching a group next school year. Approval does not create an assignment or change the timetable.",
  "assignmentRequests.create": "Request teaching",
  "assignmentRequests.empty": "No teaching requests yet",
  "assignmentRequests.dates": "Requested teaching dates",
  "assignmentRequests.note": "Request reason",
  "assignmentRequests.decisionNote": "Decision note",
  "assignmentRequests.choose": "Select a course",
  "assignmentRequests.course": "Group, subject and next school year",
  "assignmentRequests.none": "You have no eligible courses for next school year yet.",
  "assignmentRequests.outsideYear": "Select dates within the chosen school year.",
  "assignmentRequests.approve": "Approve request",
  "assignmentRequests.reject": "Reject request",
  "assignmentRequests.withdraw": "Withdraw request",
  "assignmentRequests.proposed": "Awaiting review",
  "assignmentRequests.approved": "Approved",
  "assignmentRequests.rejected": "Rejected",
  "assignmentRequests.withdrawn": "Withdrawn",
  "assignmentRequests.unknown": "Unavailable value ({{id}})",
} satisfies MessageShape<typeof cs>;
