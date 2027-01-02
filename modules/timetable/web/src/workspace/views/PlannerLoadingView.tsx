import { LoadingState, Panel, Skeleton } from "@bod/core";

import "../../planning/editor/styles.css";
import { PreparationOverview } from "../../preparation/components/PreparationOverview";
import { PlannerNavigation } from "../components/PlannerNavigation";
import { usePlannerStep } from "../hooks/usePlannerStep";
import { usesPlannerVersion } from "../planner-navigation";

// pro cekani na modul i skolni rok pouzij stejne zahlavi jako v planovaci.
export function PlannerLoadingView() {
  const { step } = usePlannerStep();
  return (
    <div className="ui-stack planner-workspace">
      <Panel>
        <div inert>
          <PlannerNavigation step={step}>
            <div className="ui-field">
              <Skeleton variant="control" />
            </div>
            <div className="ui-field">
              <Skeleton variant="control" />
            </div>
            {usesPlannerVersion(step) && <Skeleton variant="control" />}
          </PlannerNavigation>
        </div>
      </Panel>
      {step === "prepare" ? (
        <PreparationOverview />
      ) : (
        <LoadingState layout={step === "versions" ? "canvas" : "list"} />
      )}
    </div>
  );
}
