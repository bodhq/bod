import { i18n, type ModuleDefinition } from "@bod/core";
import { CalendarDays } from "lucide-react";

import "./i18n";
import { CalendarLoadingView } from "./workspace/views/CalendarLoadingView";

export const definition: ModuleDefinition = {
  id: "calendar",
  loading: CalendarLoadingView,
  navigation: {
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
