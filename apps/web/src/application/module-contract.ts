import { authPaths, type FrontendModule, type ModuleDefinition } from "@bod/core";

// lazy, memo a forwardRef vraceji objekty, bezne komponenty jsou funkce
function component(value: unknown) {
  return (
    typeof value === "function" ||
    (value !== null &&
      typeof value === "object" &&
      "$$typeof" in value &&
      typeof value.$$typeof === "symbol")
  );
}

// federovany vstup muze pochazet z jineho sestaveni nez hostitel
export function validDefinition(
  entry: ModuleDefinition | undefined,
  id: string,
): entry is ModuleDefinition {
  return (
    entry?.id === id &&
    typeof entry.navigation?.href === "string" &&
    entry.navigation.href.startsWith(`${authPaths.home}/`) &&
    typeof entry.navigation.title === "string" &&
    component(entry.navigation.icon) &&
    component(entry.loading) &&
    typeof entry.canAccess === "function" &&
    (entry.audience === undefined || typeof entry.audience === "function") &&
    (entry.breadcrumbs === undefined || typeof entry.breadcrumbs === "function") &&
    Array.isArray(entry.resources) &&
    entry.resources.every(
      (resource) =>
        typeof resource?.id === "string" &&
        typeof resource.permission === "string" &&
        Array.isArray(resource.fields) &&
        Array.isArray(resource.readFields) &&
        typeof resource.parseCreate === "function",
    ) &&
    Array.isArray(entry.workflows) &&
    entry.workflows.every(
      (workflow) =>
        typeof workflow?.id === "string" &&
        typeof workflow.permission === "string" &&
        Array.isArray(workflow.fields) &&
        typeof workflow.parse === "function",
    )
  );
}

export function validPlugin(
  plugin: FrontendModule | undefined,
  definition: ModuleDefinition,
): plugin is FrontendModule {
  return (
    validDefinition(plugin, definition.id) &&
    plugin.navigation.href === definition.navigation.href &&
    (plugin.provider === undefined || component(plugin.provider)) &&
    Array.isArray(plugin.pages) &&
    plugin.pages.every((page) => typeof page?.path === "string" && component(page.component))
  );
}
