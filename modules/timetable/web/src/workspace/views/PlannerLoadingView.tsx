import { LoadingState, NavigationButton, Panel, Skeleton, useTranslation } from "@bod/core";
import { FolderOpen } from "lucide-react";

import "../../planning/editor/styles.css";
import { PreparationOverview } from "../../preparation/components/PreparationOverview";
import { PlannerNavigation } from "../components/PlannerNavigation";
import { usePlannerStep } from "../hooks/usePlannerStep";
import { usesPlannerVersion } from "../planner-navigation";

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
              menuChevron
              size="default"
              aria-expanded={false}
            >
              <FolderOpen aria-hidden="true" size={18} />
              <span>{t("studio.planNavigation")}</span>
            </NavigationButton>
            <div className="planner-context-selectors ui-filter-surface">
              <div className="ui-field">
                <Skeleton variant="control" />
              </div>
              <div className="ui-field">
                <Skeleton variant="control" />
              </div>
              {usesPlannerVersion(step) && <Skeleton variant="control" />}
            </div>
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
