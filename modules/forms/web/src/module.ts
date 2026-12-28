import { i18n, type ModuleDefinition } from "@bod/core";
import { ClipboardList } from "lucide-react";

import "./i18n";
import { FormsLoadingView } from "./workspace/views/FormsLoadingView";

export const definition: ModuleDefinition = {
  id: "forms",
  loading: FormsLoadingView,
  navigation: {
    sections: (can) => [
      { title: i18n.t("forms:library.toAnswer"), query: { filter: "inbox" } },
      { title: i18n.t("forms:library.answered"), query: { filter: "answered" } },
      ...(can("forms.write")
        ? [{ title: i18n.t("forms:library.managed"), query: { filter: "managed" } }]
        : []),
      { title: i18n.t("forms:all"), query: { filter: "all" } },
    ],
    get title() {
      return i18n.t("forms:pageTitle");
    },
    href: "/app/forms",
    icon: ClipboardList,
  },
  resources: [],
  workflows: [],
  canAccess: (can) => ["forms.read", "forms.respond", "forms.write", "forms.manage"].some(can),
};
