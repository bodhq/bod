import type { Row } from "@bod/core";
import type { ReactNode } from "react";

import {
  NavigationButton,
  Select,
  StepProgress,
  useContainerMatch,
  useTranslation,
} from "@bod/core";
import { ChevronRight, FolderOpen, X } from "lucide-react";
import { useRef, useState } from "react";

import { usePlannerNavigation } from "../hooks/usePlannerNavigation";
import { phases } from "../planner-navigation";
import { WorkspaceNavigation } from "./WorkspaceNavigation";

const fitsStages = (rem: number) => rem * 33;

// pred nactenim planu zachovej fazi a cile podle adresy, nahrazuj jen vyber roku a planu.
export function PlannerNavigation({
  children,
  yearLabel,
  planLabel,
  versionLabel,
  step,
  activePlanId,
  version,
  go,
}: {
  children: ReactNode;
  yearLabel?: string;
  planLabel?: string;
  versionLabel?: string;
  step: string;
  activePlanId?: string;
  version?: Row;
  go?: (step: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  const labels = Object.entries({ yearLabel, planLabel, versionLabel }).filter(
    ([, label]) => !!label,
  );
  const ContextIcon = open ? X : FolderOpen;
  const action = t(open ? "planner.closeContext" : "studio.planNavigation");
  const ref = useRef<HTMLDivElement>(null);
  const compact = !useContainerMatch(ref, fitsStages, "viewport");
  const { phaseIndex, navigation } = usePlannerNavigation(step, activePlanId, version);
  return (
    <div className="ui-stack planner-header" data-compact>
      <div ref={ref} className="planner-context-row" data-narrow={compact || undefined}>
        <NavigationButton
          className="planner-context-switch"
          size="default"
          menuChevron={!open && !compact}
          aria-label={[action, ...(!open ? labels.map(([, label]) => label) : [])].join(" · ")}
          aria-controls="planner-context-selectors"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ContextIcon aria-hidden="true" size={18} />
          {!open && !compact && (
            <span className="planner-context-path">
              {labels.length
                ? labels.map(([key, label], index) => (
                    <span key={key}>
                      {index > 0 && <ChevronRight aria-hidden="true" size={14} />}
                      <span>{label}</span>
                    </span>
                  ))
                : action}
            </span>
          )}
        </NavigationButton>
        <div className="planner-context-selectors ui-filter-surface" id="planner-context-selectors">
          {children}
        </div>
        {compact ? (
          <Select
            aria-label={t("planner.navigation")}
            value={phases[phaseIndex]?.id ?? ""}
            onValueChange={(id) => go?.(id)}
          >
            {phases.map((phase, index) => (
              <option key={phase.id} value={phase.id}>
                {t("planner.numberedStage", { number: index + 1, title: t(phase.titleKey) })}
              </option>
            ))}
          </Select>
        ) : (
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
        )}
      </div>
      <WorkspaceNavigation label={t("planner.subcategories")} items={navigation} />
    </div>
  );
}
