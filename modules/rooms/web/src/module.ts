import type { ModuleDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";
import { DoorOpen } from "lucide-react";

import "./i18n/index";
import { roomBreadcrumbs } from "./workspace/breadcrumbs";
import { resources, workflows } from "./workspace/resources";
import { RoomsLoadingView } from "./workspace/views/RoomsLoadingView";

export const definition: ModuleDefinition = {
  id: "rooms",
  loading: RoomsLoadingView,
  navigation: {
    get title() {
      return moduleI18n.t("rooms:copy.rooms4");
    },
    href: "/app/rooms",
    icon: DoorOpen,
  },
  resources,
  workflows,
  breadcrumbs: roomBreadcrumbs,
  canAccess: (can) => can("rooms.manage"),
};
