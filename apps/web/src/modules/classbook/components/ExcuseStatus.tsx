import type { AbsenceExcuseItemsRead, AbsenceExcuseRequestsRead } from "@bod/api-client/types.gen";

import { Badge } from "@/core/ui/feedback/Badge";

const requestStates = {
  open: { label: "Čeká na vyřízení", tone: "info" },
  closed: { label: "Vyřízená žádost", tone: "neutral" },
  withdrawn: { label: "Stažená žádost", tone: "neutral" },
} as const;
const decisionStates = {
  pending: { label: "Čeká na rozhodnutí", tone: "info" },
  approved: { label: "Omluveno", tone: "success" },
  rejected: { label: "Zamítnuto", tone: "danger" },
} as const;

export function ExcuseRequestStatus({ status }: { status: AbsenceExcuseRequestsRead["status"] }) {
  const state = requestStates[status];
  return <Badge tone={state.tone}>{state.label}</Badge>;
}

export function ExcuseDecisionStatus({
  decision,
  status,
}: {
  decision: AbsenceExcuseItemsRead["decision"];
  status: AbsenceExcuseRequestsRead["status"];
}) {
  if (status === "withdrawn" && decision === "pending")
    return <Badge>Staženo bez rozhodnutí</Badge>;
  const state = decisionStates[decision];
  return <Badge tone={state.tone}>{state.label}</Badge>;
}
