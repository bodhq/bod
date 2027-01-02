import {
  useAuthUser,
  usePermissions,
  useQueryValue,
  useSearchParams,
  useTranslation,
} from "@bod/core";
import { useEffect, useRef } from "react";

import {
  availableTimetableItem,
  personalRequests,
  timetableMode,
  timetableViews,
} from "../navigation";

const viewFields = {
  schedule: ["scheduleView", "scheduleVariant", "den", "student", "scheduleFor"],
  changes: ["changesTab", "changesFrom", "changesTo", "teacherAbsence"],
  manage: [
    "schoolYear",
    "step",
    "plan",
    "version",
    "cycleWeek",
    "group",
    "teacher",
    "room",
    "placement",
    "loadAssignment",
    "planningGroup",
    "groupClass",
    "loadGroup",
    "lessonSearch",
    "workspace",
    "generationRun",
    "rule",
    "tab",
    "record",
    "section",
  ],
};
const resetFields = Object.fromEntries(
  Object.values(viewFields)
    .flat()
    .map((key) => [key, ""]),
);

export function useTimetableNavigation(beforeChange?: (action: () => void) => void) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const user = useAuthUser();
  const ownRequests =
    (user?.active_context ?? user?.active_role) === "teacher" && can("timetable.read");
  const [view, setView] = useQueryValue("view");
  const params = useSearchParams();
  const selected = timetableMode(view, can, params, ownRequests);
  // pamatuj jen vyber obrazovky v otevrenem modulu, vcetne prechodu pres odkaz na hodinu
  const positions = useRef(new Map<string, Record<string, string>>());
  useEffect(() => {
    positions.current.set(
      selected,
      Object.fromEntries(viewFields[selected].map((key) => [key, params.get(key) ?? ""])),
    );
  }, [selected, params]);
  return {
    can,
    read: can("timetable.read"),
    manage:
      can("timetable.edit") ||
      can("timetable.substitute") ||
      can("timetable.extra.request") ||
      can("timetable.extra.review") ||
      ownRequests,
    selected,
    items: timetableViews
      .filter((item) => availableTimetableItem(item, can, ownRequests))
      .map((item) => ({
        id: item.id,
        title: t(
          item.id === "changes" && personalRequests(can, ownRequests)
            ? "requests.title"
            : item.titleKey,
        ),
        mobileTitle:
          item.id === "manage"
            ? t("navigation.buildShort")
            : item.id === "changes"
              ? t(
                  personalRequests(can, ownRequests)
                    ? "navigation.requestsShort"
                    : "navigation.changesShort",
                )
              : undefined,
        icon: item.icon,
      })),
    select: (value: string) => {
      if (value === selected) return;
      const action = () =>
        setView(value, {
          ...resetFields,
          ...positions.current.get(value),
          focusLesson: "",
          evidence: "",
          canvasFocus: "",
        });
      if (beforeChange) beforeChange(action);
      else action();
    },
  };
}
