import type { AbsenceExcuseItemsRead, AbsenceExcuseRequestsRead } from "@bod/api-client/types.gen";

import { Badge } from "@bod/core";

import { excuseDecisionStates, excuseRequestStates } from "../excuse-status";

export function ExcuseRequestStatus({ status }: { status: AbsenceExcuseRequestsRead["status"] }) {
  const state = excuseRequestStates[status];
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
  const state = excuseDecisionStates[decision];
  return <Badge tone={state.tone}>{state.label}</Badge>;
}
