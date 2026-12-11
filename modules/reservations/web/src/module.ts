import { i18n, type ModuleDefinition } from "@bod/core";
import { CalendarCheck } from "lucide-react";

import "./i18n";
import { LoadingView } from "./views/LoadingView";

export const definition: ModuleDefinition = {
  id: "reservations",
  loading: LoadingView,
  navigation: {
    get title() {
      return i18n.t("reservations:pageTitle");
    },
    href: "/app/reservations",
    icon: CalendarCheck,
  },
  resources: [],
  workflows: [],
  canAccess: (can) => ["reservations.use", "reservations.manage"].some(can),
};
