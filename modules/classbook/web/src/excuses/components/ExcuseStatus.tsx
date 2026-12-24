import type { AbsenceExcuseItemsRead, AbsenceExcuseRequestsRead } from "@bod/api-client/types.gen";

import { i18n as moduleI18n, useTranslation as useModuleTranslation, ValueText } from "@bod/core";

import { excuseDecisionStates, excuseRequestStates } from "../excuse-status";

// pro stav omluvenky, duvod a hodiny zobraz v detailu.
export function ExcuseRequestStatus({ status }: { status: AbsenceExcuseRequestsRead["status"] }) {
  const state = excuseRequestStates[status];
  return (
    <ValueText emphasis tone={state.tone}>
      {state.label}
    </ValueText>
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
    return (
      <ValueText emphasis>{moduleI18n.t("classbook:copy.withdrawnWithoutADecision")}</ValueText>
    );
  const state = excuseDecisionStates[decision];
  return (
    <ValueText emphasis tone={state.tone}>
      {state.label}
    </ValueText>
  );
}
