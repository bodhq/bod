import {
  EmptyState,
  ModuleLayout,
  useAuthUser,
  useConfirm,
  usePermissions,
  useQueryValue,
  useSearchParams,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { SchoolYearScope, schoolRole } from "@bod/school";
import { useState } from "react";

import { ScheduleWorkspace } from "../../schedule/views/ScheduleWorkspace";
import { SubstitutionWorkspace } from "../../substitution/views/SubstitutionWorkspace";
import { workspaceApi } from "../api";
import { availableTimetableItem, timetableMode, timetableViews } from "../navigation";
import "../visuals.css";
import { PlannerWorkspace } from "./PlannerWorkspace";

export function TimetableView() {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const user = useAuthUser();
  const ownRequests = schoolRole(user) === "teacher" && can("timetable.read");
  const params = useSearchParams();
  const [view, setView] = useQueryValue("view");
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
  const read = can("timetable.read");
  const manage = can("timetable.edit") || can("timetable.substitute") || ownRequests;

  const selected = timetableMode(view, can, params, ownRequests);
  const navigation = manage ? (
    <ViewSwitcher
      label={t("navigation.title")}
      items={timetableViews
        .filter((item) => availableTimetableItem(item, can, ownRequests))
        .map((item) => ({
          id: item.id,
          title: t(
            item.id === "changes" &&
              ownRequests &&
              !can("timetable.substitute") &&
              !can("timetable.edit")
              ? "requests.title"
              : item.titleKey,
          ),
          icon: item.icon,
        }))}
      value={selected}
      onChange={(value) =>
        navigate(() =>
          setView(
            value,
            Object.fromEntries(
              [
                "step",
                "tab",
                "evidence",
                "record",
                "plan",
                "version",
                "cycleWeek",
                "group",
                "teacher",
                "room",
                "placement",
                "loadAssignment",
                "lessonSearch",
              ].map((key) => [key, ""]),
            ),
          ),
        )
      }
    />
  ) : undefined;
  return (
    <ModuleLayout
      title={t("navigation.title")}
      navigation={navigation}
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
