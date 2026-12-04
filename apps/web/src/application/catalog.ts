import { installedModules } from "./installed-modules";

export const modules = installedModules;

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
