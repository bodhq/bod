import { EmptyState, ModuleLayout, useConfirm, useTranslation, ViewSwitcher } from "@bod/core";
import { SchoolYearScope } from "@bod/school";
import { useState } from "react";

import { ScheduleWorkspace } from "../../schedule/views/ScheduleWorkspace";
import { SubstitutionWorkspace } from "../../substitution/views/SubstitutionWorkspace";
import { workspaceApi } from "../api";
import { useTimetableNavigation } from "../useTimetableNavigation";
import "../visuals.css";
import { PlannerWorkspace } from "./PlannerWorkspace";

export function TimetableView() {
  const { t } = useTranslation("timetable");
  const [dirty, setDirty] = useState(false);
  const confirm = useConfirm();
  const navigate = (action: () => void) => {
    if (!dirty) {
      action();
      return;
    }
    confirm({
      title: t("view.discardTitle"),
      description: t("view.discardDescription"),
      confirmLabel: t("view.discard"),
      destructive: true,
      onConfirm: action,
    });
  };
  const navigation = useTimetableNavigation(navigate);
  const { can, read, manage, selected } = navigation;
  return (
    <ModuleLayout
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
      className={selected === "manage" ? "timetable-planning-page" : undefined}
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
          beforeChange={navigate}
          source={{ key: "timetable-planning", load: workspaceApi.schoolYears }}
        >
          {(yearSelector) =>
            can("timetable.edit") ? (
              <PlannerWorkspace yearSelector={yearSelector} onDirtyChange={setDirty} />
            ) : null
          }
        </SchoolYearScope>
      )}
    </ModuleLayout>
  );
}
