import { i18n } from "@bod/core";

import {
  availableTimetableItem,
  dailySections,
  personalRequests,
  timetableViews,
} from "./navigation";
import { phases, steps } from "./planner-navigation";

export function timetableSections(can: (permission: string) => boolean, role?: string | null) {
  const own = role === "teacher" && can("timetable.read");
  const visible = (item: Parameters<typeof availableTimetableItem>[0]) =>
    availableTimetableItem(item, can, own);
  const schedule = timetableViews[0];
  return [
    ...(visible(schedule)
      ? [
          {
            title: i18n.t("timetable:copy.week2"),
            query: { view: "schedule", scheduleView: "week" },
          },
          { title: i18n.t("timetable:copy.day"), query: { view: "schedule", scheduleView: "day" } },
        ]
      : []),
    ...dailySections.filter(visible).map((item) => ({
      group: i18n.t(
        personalRequests(can, own) ? "timetable:requests.title" : "timetable:navigation.changes",
      ),
      title: i18n.t(`timetable:${item.titleKey}`),
      icon: item.icon,
      query: { view: "changes", changesTab: item.id },
    })),
    ...(can("timetable.edit")
      ? phases.flatMap((phase) =>
          phase.ids.flatMap((id) => {
            const step = steps.find((item) => item.id === id);
            return step
              ? [
                  {
                    group: i18n.t(`timetable:${phase.titleKey}`),
                    title: i18n.t(`timetable:${step.titleKey}`),
                    icon: step.icon,
                    query: { view: "manage", step: id },
                  },
                ]
              : [];
          }),
        )
      : []),
  ];
}
