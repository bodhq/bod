import {
  useAuthUser,
  usePermissions,
  useQueryValue,
  useSearchParams,
  useTranslation,
} from "@bod/core";

import { availableTimetableItem, timetableMode, timetableViews } from "./navigation";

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
          item.id === "changes" &&
            ownRequests &&
            !can("timetable.substitute") &&
            !can("timetable.edit")
            ? "requests.title"
            : item.titleKey,
        ),
        icon: item.icon,
      })),
    select: (value: string) => {
      const action = () =>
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
        );
      if (beforeChange) beforeChange(action);
      else action();
    },
  };
}
