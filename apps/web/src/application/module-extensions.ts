import type { FrontendModule, MessageReference, ModuleExtensions, PluginCatalog } from "@bod/core";

import { warnModule } from "./module-diagnostics";

import owners from "virtual:bod-extension-owners";

export function extensionOwner(key: Exclude<keyof ModuleExtensions, "access.audit-titles">) {
  return Object.hasOwn(owners, key) ? owners[key] : undefined;
}

function validContribution(id: string, key: string, value: unknown) {
  if (!Object.hasOwn(owners, key) || owners[key as keyof typeof owners] !== id) return false;
  if (key === "access.correction-events") {
    return (
      !!value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.entries(value).every(
        ([entity, events]) =>
          /^[a-z][a-z0-9_]*$/.test(entity) &&
          Array.isArray(events) &&
          events.every((event) => typeof event === "string" && event.startsWith(`${id}.`)),
      )
    );
  }
  if (typeof value !== "function") return false;
  return (
    !key.startsWith("school.enrollment-impact.") ||
    ("canAccess" in value && typeof value.canAccess === "function")
  );
}

export function collectModuleExtensions(
  modules: readonly FrontendModule[],
  catalog: PluginCatalog,
): Record<string, unknown> {
  const providers = new Map<string, string[]>();
  const extensions: Record<string, unknown> = Object.create(null);
  const auditTitles: Record<string, unknown> = Object.create(null);
  for (const { id, extensionVersion, extensions: contributions } of modules) {
    // puvodni balicky pouzivaly prvni kontrakt bez cisla verze
    if (extensionVersion !== undefined && extensionVersion !== 1) {
      warnModule({ code: "unsupported_extension_version", id, extensionVersion });
      continue;
    }
    for (const [key, value] of Object.entries(contributions ?? {})) {
      if (key === "access.audit-titles") {
        if (value && typeof value === "object") {
          for (const [event, title] of Object.entries(value)) {
            if (
              event.startsWith(`${id}.`) &&
              title?.namespace === id &&
              typeof title.key === "string"
            )
              auditTitles[event] = title;
          }
        }
        continue;
      }
      const sources = providers.get(key);
      if (sources) {
        sources.push(id);
        delete extensions[key];
      } else {
        providers.set(key, [id]);
        if (validContribution(id, key, value)) extensions[key] = value;
        else warnModule({ code: "invalid_module_extension", id, key });
      }
    }
  }
  // nejednoznacny klic vynechame, ostatni rozsireni zustanou dostupna
  for (const [extension, owners] of providers) {
    if (owners.length > 1) {
      warnModule({ code: "duplicate_module_extension", extension, providers: owners });
    }
  }
  extensions["access.audit-titles"] = auditTitles;
  extensions["access.role-contexts"] = catalog.modules.flatMap((item) =>
    Object.entries(item.role_contexts).map(([value, label]) => ({ value, label })),
  );
  extensions["access.permission-notes"] = modules.flatMap(({ id, permissionNotes }) =>
    Object.entries(permissionNotes ?? {}).flatMap(([code, note]) =>
      note?.message?.namespace === id &&
      typeof note.message.key === "string" &&
      (note.unless === undefined || typeof note.unless === "string")
        ? [{ code, message: note.message, unless: note.unless }]
        : [],
    ),
  );
  const roleKeys = new Map(modules.map((module) => [module.id, module.roleLabels]));
  const labels = new Map<string, { title: string; translation?: MessageReference }>();
  for (const item of catalog.modules) {
    for (const [code, role] of Object.entries(item.roles)) {
      const previous = labels.get(code);
      const translation = roleKeys.get(item.id)?.[code];
      // dalsi modul muze stejne roli jen doplnovat opravneni
      if (previous?.translation && !translation) continue;
      labels.set(code, { title: role.title, translation });
    }
  }
  extensions["access.default-roles"] = [...labels.keys()];
  extensions["access.role-labels"] = Object.fromEntries(labels);
  return extensions;
}
