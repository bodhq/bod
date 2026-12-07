import type { ModuleDefinition } from "@bod/core";

import { DoorOpen } from "lucide-react";

import { roomBreadcrumbs } from "./breadcrumbs";
import { resources, workflows } from "./resources";
import { RoomsLoadingView } from "./views/RoomsLoadingView";

export const definition: ModuleDefinition = {
  id: "rooms",
  loading: RoomsLoadingView,
  navigation: { title: "Učebny", href: "/app/rooms", icon: DoorOpen },
  resources,
  workflows,
  breadcrumbs: roomBreadcrumbs,
  canAccess: (can) => can("rooms.manage"),
};
