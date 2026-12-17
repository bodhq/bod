import type { MessageShape } from "@bod/core";

export const cs = {
  "filters.childPeriod": "Dítě a období docházky",
  "filters.period": "Období docházky",
  "filters.requestStatus": "Stav žádosti",
  "filters.allRequests": "Všechny",
  "filters.openRequests": "Čeká na vyřízení",
  "filters.closedRequests": "Vyřízené",
  "filters.withdrawnRequests": "Stažené",
  "audit.unexcusedAt": "Označeno jako neomluvené",
  "audit.unexcusedBy": "O neomluvení rozhodl",
  "navigation.title": "Třídnice",
  "navigation.records": "Správa záznamů",
  "navigation.personal": "Docházka",
} as const;

export const en = {
  "filters.childPeriod": "Child and attendance period",
  "filters.period": "Attendance period",
  "filters.requestStatus": "Request status",
  "filters.allRequests": "All",
  "filters.openRequests": "Pending",
  "filters.closedRequests": "Resolved",
  "filters.withdrawnRequests": "Withdrawn",
  "audit.unexcusedAt": "Marked as unexcused",
  "audit.unexcusedBy": "Marked unexcused by",
  "navigation.title": "Class register",
  "navigation.records": "Record management",
  "navigation.personal": "Attendance",
} satisfies MessageShape<typeof cs>;
