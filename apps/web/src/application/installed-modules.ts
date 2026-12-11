import type { FrontendModule, ModuleDefinition } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";
import { loadRemote, preloadRemote, registerRemotes } from "@module-federation/enhanced/runtime";

import { version } from "../../package.json";

export async function loadModules(
  onDefinitions?: (definitions: ModuleDefinition[]) => void,
): Promise<FrontendModule[]> {
  const response = await fetch("/api/v1/system/plugins", {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(moduleI18n.t("application:copy.couldNotLoadInstalledModules"));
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
      throw new Error(moduleI18n.t("application:copy.theWebAndApiVersionsDoNot"));
    }
    sessionStorage.setItem(mismatchKey, mismatch);
    window.location.reload();
    throw new Error(moduleI18n.t("application:copy.loadingANewApplicationVersion"));
  }
  sessionStorage.removeItem(mismatchKey);
  registerRemotes(catalog.modules.map((item) => ({ name: item.id, entry: item.entry })));
  const definitions: ModuleDefinition[] = [];
  // stahovani neblokuje zobrazeni definic; jejich inicializace dodrzuje zavislosti
  await Promise.all([
    preloadRemote(
      catalog.modules.map((item) => ({
        nameOrAlias: item.id,
        exposes: ["definition", "plugin", "public"],
        resourceCategory: "sync",
      })),
    ),
    (async () => {
      for (const item of catalog.modules) {
        // verejne API musi byt pripravene drive, nez se inicializuje dalsi agenda
        const api = await loadRemote(`${item.id}/public`);
        const entry = await loadRemote<{ definition: ModuleDefinition }>(`${item.id}/definition`);
        if (!api || !entry || entry.definition.id !== item.id)
          throw new Error(
            moduleI18n.t("application:copy.invalidFrontendForModule", { value0: item.id }),
          );
        definitions.push(entry.definition);
        onDefinitions?.([...definitions]);
      }
    })(),
  ]);
  const modules: FrontendModule[] = [];
  // katalog API uz radi moduly podle deklarovanych zavislosti
  for (const item of catalog.modules) {
    const entry = await loadRemote<{ default: FrontendModule }>(`${item.id}/plugin`);
    if (!entry || entry.default.id !== item.id)
      throw new Error(
        moduleI18n.t("application:copy.invalidFrontendForModule", { value0: item.id }),
      );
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
