import { EmptyState, ModuleLayout, useDiscardGuard, useTranslation, ViewSwitcher } from "@bod/core";
import { SchoolYearScope } from "@bod/school";
import { lazy, Suspense, useState } from "react";

import { ScheduleWorkspace } from "../../schedule/views/ScheduleWorkspace";
import { SubstitutionWorkspace } from "../../substitution/views/SubstitutionWorkspace";
import { workspaceApi } from "../api";
import { useTimetableNavigation } from "../hooks/useTimetableNavigation";
import "../visuals.css";
import { PlannerLoadingView } from "./PlannerLoadingView";

const PlannerWorkspace = lazy(async () => ({
  default: (await import("./PlannerWorkspace")).PlannerWorkspace,
}));

export function TimetableView() {
  const { t } = useTranslation("timetable");
  const [dirty, setDirty] = useState(false);
  const navigate = useDiscardGuard(dirty, false);
  const navigation = useTimetableNavigation(navigate);
  const { can, read, manage, selected } = navigation;
  return (
    <ModuleLayout
      contentKey={selected}
      variant={selected === "schedule" ? "workspace" : "wide"}
      title={t("navigation.title")}
      navigation={
        manage ? (
          <ViewSwitcher
            label={t("navigation.title")}
            items={navigation.items}
            value={selected}
            onChange={navigation.select}
          />
        ) : undefined
      }
    >
      {!read && !manage ? (
        <EmptyState title={t("view.noAccess")}>{t("view.accessHint")}</EmptyState>
      ) : selected === "schedule" ? (
        <ScheduleWorkspace />
      ) : selected === "changes" ? (
        <SubstitutionWorkspace onDirtyChange={setDirty} />
      ) : (
        <SchoolYearScope
          compact
          inline
          showLabel={false}
          fallback={<PlannerLoadingView />}
          beforeChange={navigate}
          source={{ key: "timetable-planning", load: workspaceApi.schoolYears }}
        >
          {(yearSelector) =>
            can("timetable.edit") ? (
              <Suspense fallback={<PlannerLoadingView />}>
                <PlannerWorkspace yearSelector={yearSelector} onDirtyChange={setDirty} />
              </Suspense>
            ) : null
          }
        </SchoolYearScope>
      )}
    </ModuleLayout>
  );
}
