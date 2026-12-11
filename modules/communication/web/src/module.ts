import { i18n, type ModuleDefinition } from "@bod/core";
import { MessageSquare } from "lucide-react";

import "./i18n";
import { LoadingView } from "./views/LoadingView";

export const definition: ModuleDefinition = {
  id: "communication",
  loading: LoadingView,
  navigation: {
    get title() {
      return i18n.t("communication:pageTitle");
    },
    href: "/app/communication",
    icon: MessageSquare,
  },
  resources: [],
  workflows: [],
  canAccess: (can) => ["communication.use"].some(can),
};
