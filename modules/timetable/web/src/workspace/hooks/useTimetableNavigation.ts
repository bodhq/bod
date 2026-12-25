import {
  useAuthUser,
  usePermissions,
  useQueryValue,
  useSearchParams,
  useTranslation,
} from "@bod/core";

import {
  availableTimetableItem,
  personalRequests,
  timetableMode,
  timetableViews,
} from "../navigation";

export function useTimetableNavigation(beforeChange?: (action: () => void) => void) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const user = useAuthUser();
  const ownRequests =
    (user?.active_context ?? user?.active_role) === "teacher" && can("timetable.read");
  const [view, setView] = useQueryValue("view");
  const selected = timetableMode(view, can, useSearchParams(), ownRequests);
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
        icon: item.icon,
      })),
    select: (value: string) => {
      if (value === selected) return;
      const action = () =>
        setView(value, {
          step: value === "manage" ? "prepare" : "",
          focusLesson: "",
          tab: "",
          evidence: "",
          record: "",
          plan: "",
          version: "",
          cycleWeek: "",
          group: "",
          teacher: "",
          room: "",
          placement: "",
          loadAssignment: "",
          planningGroup: "",
          groupClass: "",
          loadGroup: "",
          lessonSearch: "",
          workspace: "",
          canvasFocus: "",
          generationRun: "",
        });
      if (beforeChange) beforeChange(action);
      else action();
    },
  };
}
