import type { FrontendModule } from "@bod/core";

import { loadRemote, registerRemotes } from "@module-federation/enhanced/runtime";

import { version } from "../../package.json";

export async function loadModules(): Promise<FrontendModule[]> {
  const response = await fetch("/api/v1/system/plugins", {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Nelze načíst instalované agendy.");
  const catalog: {
    core_version: string;
    modules: {
      id: string;
      entry: string;
      roles: Record<string, { title: string }>;
      role_contexts: Record<string, string>;
    }[];
  } = await response.json();
  const mismatchKey = "bod:core-version-mismatch";
  if (catalog.core_version !== version) {
    const mismatch = `${version}:${catalog.core_version}`;
    if (sessionStorage.getItem(mismatchKey) === mismatch) {
      throw new Error("Verze webu a API se neshodují. Zkus to po dokončení aktualizace.");
    }
    sessionStorage.setItem(mismatchKey, mismatch);
    window.location.reload();
    throw new Error("Načítá se nová verze aplikace.");
  }
  sessionStorage.removeItem(mismatchKey);
  registerRemotes(catalog.modules.map((item) => ({ name: item.id, entry: item.entry })));
  const modules: FrontendModule[] = [];
  for (const item of catalog.modules) {
    const entry = await loadRemote<{ default: FrontendModule }>(`${item.id}/plugin`);
    if (!entry || entry.default.id !== item.id)
      throw new Error(`Neplatný frontend modulu ${item.id}.`);
    modules.push({
      ...entry.default,
      extensions: {
        ...entry.default.extensions,
        "access.role-contexts": Object.entries(item.role_contexts).map(([value, label]) => ({
          value,
          label,
        })),
        "access.default-roles": Object.keys(item.roles),
        "access.role-labels": Object.fromEntries(
          Object.entries(item.roles).map(([code, role]) => [code, role.title]),
        ),
      },
    });
  }
  return modules;
}
