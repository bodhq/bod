import type { AbsenceExcuseItemsRead, AbsenceExcuseRequestsRead } from "@bod/api-client/types.gen";

import { Badge, i18n as moduleI18n, useTranslation as useModuleTranslation } from "@bod/core";

import { excuseDecisionStates, excuseRequestStates } from "../excuse-status";

// pro stav omluvenky, duvod a hodiny zobraz v detailu.
export function ExcuseRequestStatus({ status }: { status: AbsenceExcuseRequestsRead["status"] }) {
  const state = excuseRequestStates[status];
  return (
    <Badge kind="status" tone={state.tone}>
      {state.label}
    </Badge>
  );
}

export function ExcuseDecisionStatus({
  decision,
  status,
}: {
  decision: AbsenceExcuseItemsRead["decision"];
  status: AbsenceExcuseRequestsRead["status"];
}) {
  useModuleTranslation("classbook");
  if (status === "withdrawn" && decision === "pending")
    return <Badge kind="status">{moduleI18n.t("classbook:copy.withdrawnWithoutADecision")}</Badge>;
  const state = excuseDecisionStates[decision];
  return (
    <Badge kind="status" tone={state.tone}>
      {state.label}
    </Badge>
  );
}
