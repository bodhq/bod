import type { ResourceDefinition, WorkflowDefinition } from "@/core/records/types";
import type { NavigationItem } from "@/core/shell/navigation";

import { BookOpen, CalendarDays, DoorOpen, GraduationCap } from "lucide-react";

import { classbookViews } from "@/modules/classbook/navigation";
import {
  resources as classbook,
  workflows as classbookActions,
} from "@/modules/classbook/resources";
import { workflows as roomActions, resources as rooms } from "@/modules/rooms/resources";
import { resources as school, workflows as schoolActions } from "@/modules/school/resources";
import {
  resources as timetable,
  workflows as timetableActions,
} from "@/modules/timetable/resources";

interface ModuleDefinition {
  id: string;
  navigation: NavigationItem;
  resources: ResourceDefinition[];
  workflows: WorkflowDefinition[];
  canAccess: (can: (permission: string) => boolean, role?: string | null) => boolean;
}

/** Frontend agendas shipped with the current API; this is not an installation manifest. */
export const modules: ModuleDefinition[] = [
  {
    id: "timetable",
    navigation: { title: "Rozvrh", href: "/app/timetable", icon: CalendarDays },
    resources: timetable,
    workflows: timetableActions,
    canAccess: (can) => ["timetable.read", "timetable.edit", "timetable.substitute"].some(can),
  },
  {
    id: "classbook",
    navigation: {
      title: "Třídnice",
      personalTitle: "Docházka",
      href: "/app/classbook",
      icon: BookOpen,
    },
    resources: classbook,
    workflows: classbookActions,
    canAccess: (can, role) => classbookViews(can, role).length > 0,
  },
  {
    id: "school",
    navigation: { title: "Škola", href: "/app/school", icon: GraduationCap },
    resources: school,
    workflows: schoolActions,
    canAccess: (can) => can("school.manage"),
  },
  {
    id: "rooms",
    navigation: { title: "Učebny", href: "/app/rooms", icon: DoorOpen },
    resources: rooms,
    workflows: roomActions,
    canAccess: (can) => can("rooms.manage"),
  },
];

export const resources = modules.flatMap((module) => module.resources);
export const workflows = modules.flatMap((module) => module.workflows);

export function getResource(id: string) {
  const resource = resources.find((item) => item.id === id);
  if (!resource) throw new Error(`Neznámá evidence: ${id}`);
  return resource;
}
export function getWorkflow(id: string) {
  const workflow = workflows.find((item) => item.id === id);
  if (!workflow) throw new Error(`Neznámá operace: ${id}`);
  return workflow;
}
