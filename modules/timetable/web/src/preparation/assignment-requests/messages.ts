import type { MessageShape } from "@bod/core";
export const assignmentRequestsCs = {
  "assignmentRequests.title": "Žádosti o výuku",
  "assignmentRequests.hint":
    "Požadavky učitelů na pokračování výuky skupiny v příštím školním roce. Schválení žádosti samo nevytvoří úvazek ani nezmění rozvrh.",
  "assignmentRequests.create": "Požádat o výuku",
  "assignmentRequests.empty": "Zatím žádné žádosti o výuku",
  "assignmentRequests.group": "Zdrojová skupina",
  "assignmentRequests.subject": "Předmět",
  "assignmentRequests.year": "Cílový školní rok",
  "assignmentRequests.dates": "Období požadované výuky",
  "assignmentRequests.note": "Zdůvodnění žádosti",
  "assignmentRequests.decisionNote": "Poznámka k rozhodnutí",
  "assignmentRequests.directory":
    "Pro podání žádosti chybí přístup k výběru školních roků, skupin nebo předmětů. Správce musí zajistit dostupné podklady pro učitele.",
  "assignmentRequests.nextYear":
    "Vyberte skupinu ze zdrojového roku a nejbližší následující školní rok. Žádat lze pouze pro budoucí školní rok.",
  "assignmentRequests.approve": "Schválit žádost",
  "assignmentRequests.reject": "Zamítnout žádost",
  "assignmentRequests.withdraw": "Stáhnout žádost",
  "assignmentRequests.proposed": "Čeká na posouzení",
  "assignmentRequests.approved": "Schváleno",
  "assignmentRequests.rejected": "Zamítnuto",
  "assignmentRequests.withdrawn": "Staženo",
  "assignmentRequests.unknown": "Nedostupný údaj ({{id}})",
};
export const assignmentRequestsEn = {
  "assignmentRequests.title": "Teaching requests",
  "assignmentRequests.hint":
    "Teachers can request to continue teaching a group next school year. Approval does not create an assignment or change the timetable.",
  "assignmentRequests.create": "Request teaching",
  "assignmentRequests.empty": "No teaching requests yet",
  "assignmentRequests.group": "Source group",
  "assignmentRequests.subject": "Subject",
  "assignmentRequests.year": "Target school year",
  "assignmentRequests.dates": "Requested teaching dates",
  "assignmentRequests.note": "Request reason",
  "assignmentRequests.decisionNote": "Decision note",
  "assignmentRequests.directory":
    "School years, groups or subjects are unavailable for selection. An administrator needs to provide teachers with access to the required choices.",
  "assignmentRequests.nextYear":
    "Choose a group from the source year and the next school year. Requests are only allowed for a future school year.",
  "assignmentRequests.approve": "Approve request",
  "assignmentRequests.reject": "Reject request",
  "assignmentRequests.withdraw": "Withdraw request",
  "assignmentRequests.proposed": "Awaiting review",
  "assignmentRequests.approved": "Approved",
  "assignmentRequests.rejected": "Rejected",
  "assignmentRequests.withdrawn": "Withdrawn",
  "assignmentRequests.unknown": "Unavailable value ({{id}})",
} satisfies MessageShape<typeof assignmentRequestsCs>;
