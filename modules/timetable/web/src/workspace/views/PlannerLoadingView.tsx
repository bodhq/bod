import { LoadingState, NavigationButton, Panel, Skeleton, useTranslation } from "@bod/core";

import "../../planning/editor/styles.css";
import { PlannerNavigation } from "../components/PlannerNavigation";
import { usePlannerStep } from "../hooks/usePlannerStep";

// pro cekani na modul i skolni rok pouzij stejne zahlavi jako v planovaci.
export function PlannerLoadingView() {
  const { t } = useTranslation("timetable");
  const { step } = usePlannerStep();
  return (
    <div className="ui-stack planner-workspace">
      <Panel>
        <div inert>
          <PlannerNavigation step={step}>
            <NavigationButton
              className="planner-context-switch"
              size="default"
              aria-expanded={false}
            >
              {t("studio.planNavigation")}
            </NavigationButton>
            <div className="planner-context-selectors">
              <Skeleton variant="control" />
              <Skeleton variant="title" />
            </div>
          </PlannerNavigation>
        </div>
      </Panel>
      <LoadingState />
    </div>
  );
}
