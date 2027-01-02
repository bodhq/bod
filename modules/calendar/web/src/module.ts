import { i18n, type ModuleDefinition, today } from "@bod/core";
import { CalendarDays } from "lucide-react";

import "./i18n";
import { calendarPresets } from "./workspace/periods";
import { CalendarLoadingView } from "./workspace/views/CalendarLoadingView";

export const definition: ModuleDefinition = {
  id: "calendar",
  permissionNotes: {
    "calendar.manage": {
      message: { namespace: "calendar", key: "events.manageOnly" },
      unless: "calendar.write",
    },
  },
  loading: CalendarLoadingView,
  navigation: {
    sections: () =>
      calendarPresets(today()).map(({ from, to, label }) => ({
        title: label,
        query: { from, to },
      })),
    get title() {
      return i18n.t("calendar:pageTitle");
    },
    href: "/app/calendar",
    icon: CalendarDays,
  },
  resources: [],
  workflows: [],
  canAccess: (can) => ["calendar.read", "calendar.write", "calendar.manage"].some(can),
};
