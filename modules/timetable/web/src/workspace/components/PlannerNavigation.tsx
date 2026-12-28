import type { Row } from "@bod/core";
import type { ReactNode } from "react";

import { StepProgress, useTranslation } from "@bod/core";

import { usePlannerNavigation } from "../hooks/usePlannerNavigation";
import { phases } from "../planner-navigation";
import { WorkspaceNavigation } from "./WorkspaceNavigation";

// pred nactenim planu zachovej fazi a cile podle adresy, nahrazuj jen vyber roku a planu.
export function PlannerNavigation({
  children,
  step,
  activePlanId,
  version,
  go,
}: {
  children: ReactNode;
  step: string;
  activePlanId?: string;
  version?: Row;
  go?: (step: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const { phaseIndex, navigation } = usePlannerNavigation(step, activePlanId, version);
  return (
    <div className="ui-stack planner-header" data-compact>
      <div className="planner-context-row">
        {children}
        <StepProgress
          density="compact"
          label={t("planner.navigation")}
          steps={phases.map((item) => t(item.titleKey))}
          current={phaseIndex}
          onChange={(index) => {
            const next = phases[index];
            if (next) go?.(next.id);
          }}
        />
      </div>
      <WorkspaceNavigation label={t("planner.subcategories")} items={navigation} />
    </div>
  );
}
