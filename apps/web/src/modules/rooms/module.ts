import type { ModuleDefinition } from "@/core/modules/contracts";

import { DoorOpen } from "lucide-react";

import { roomBreadcrumbs } from "./breadcrumbs";
import { resources, workflows } from "./resources";

export const definition: ModuleDefinition = {
  id: "rooms",
  navigation: { title: "Učebny", href: "/app/rooms", icon: DoorOpen },
  resources,
  workflows,
  breadcrumbs: roomBreadcrumbs,
  canAccess: (can) => can("rooms.manage"),
};
