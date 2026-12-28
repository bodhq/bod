import { i18n, type ModuleDefinition } from "@bod/core";
import { MessageSquare, MessagesSquare, Users } from "lucide-react";

import "./i18n";
import { CommunicationLoadingView } from "./workspace/views/CommunicationLoadingView";

export const definition: ModuleDefinition = {
  id: "communication",
  loading: CommunicationLoadingView,
  navigation: {
    sections: () => [
      {
        title: i18n.t("communication:conversations"),
        query: { pane: "chats" },
        icon: MessagesSquare,
      },
      { title: i18n.t("communication:teams"), query: { pane: "teams" }, icon: Users },
    ],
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
