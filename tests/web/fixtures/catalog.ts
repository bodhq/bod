import { definition as classbook } from "@modules/classbook/module";
import { definition as rooms } from "@modules/rooms/module";
import { definition as school } from "@modules/school/module";
import { definition as timetable } from "@modules/timetable/module";

export const modules = [school, rooms, timetable, classbook];
export const resources = modules.flatMap((module) => module.resources);
export const workflows = modules.flatMap((module) => module.workflows);

export function getResource(id: string) {
  const resource = resources.find((item) => item.id === id);
  if (!resource) throw new Error(`Unknown fixture resource: ${id}`);
  return resource;
}
