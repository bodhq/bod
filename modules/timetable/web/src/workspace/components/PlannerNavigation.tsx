import type { Row } from "@bod/core";
import type { ReactNode } from "react";

import { StepProgress, SubNavigation, useTranslation } from "@bod/core";

import { usePlannerNavigation } from "../hooks/usePlannerNavigation";
import { phases } from "../planner-navigation";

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
    <div className="ui-stack w-full planner-header" data-compact>
      <div className="planner-context-row">
        {children}
        <StepProgress
          density="compact"
          label={t("planner.navigation")}
          steps={phases.map((item) => {
            if (item.id === "review") {
              if (version?.status === "published") return t("review.publishedStep");
              if (version?.status === "archived") return t("review.archivedStep");
            }
            return t(item.titleKey);
          })}
          current={phaseIndex}
          onChange={(index) => {
            const next = phases[index];
            if (next) go?.(next.id);
          }}
        />
      </div>
      <SubNavigation label={t("planner.subcategories")} items={navigation} />
    </div>
  );
}
