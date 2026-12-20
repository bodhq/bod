import type { FrontendModule, ModuleDefinition, PluginCatalog } from "@bod/core";

import { loadRemote, preloadRemote, registerRemotes } from "@module-federation/enhanced/runtime";

import { version } from "../../package.json";

// jazyk uctu muze dorazit az po chybe katalogu, proto prekladame az pri vykresleni
export class ModuleLoadError extends Error {
  constructor(
    readonly reason: "catalog" | "versionMismatch" | "updating" | { invalidModule: string },
  ) {
    super(typeof reason === "string" ? reason : "invalid");
  }
}

export interface LoadedModules {
  modules: FrontendModule[];
  publicApis: ReadonlyMap<string, unknown>;
}

export async function loadModules(
  catalog: PluginCatalog,
  onDefinitions?: (definitions: ModuleDefinition[]) => void,
): Promise<LoadedModules> {
  const mismatchKey = "bod:core-version-mismatch";
  if (catalog.core_version !== version) {
    const mismatch = `${version}:${catalog.core_version}`;
    let retry = false;
    try {
      if (sessionStorage.getItem(mismatchKey) !== mismatch) {
        sessionStorage.setItem(mismatchKey, mismatch);
        retry = true;
      }
    } catch {
      // bez ulozeni znacky by se aplikace mohla obnovovat donekonecna
    }
    if (!retry) throw new ModuleLoadError("versionMismatch");
    window.location.reload();
    throw new ModuleLoadError("updating");
  }
  try {
    sessionStorage.removeItem(mismatchKey);
  } catch {
    // pri shode verzi neni uloziste pro spusteni potreba
  }
  if (!catalog.modules.length) return { modules: [], publicApis: new Map() };
  registerRemotes(catalog.modules.map((item) => ({ name: item.id, entry: item.entry })));
  const publicApis = new Map<string, unknown>();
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
        if (!api || entry?.definition?.id !== item.id)
          throw new ModuleLoadError({ invalidModule: item.id });
        publicApis.set(item.id, api);
        definitions.push(entry.definition);
        onDefinitions?.([...definitions]);
      }
    })(),
  ]);
  const modules: FrontendModule[] = [];
  // katalog API uz radi moduly podle deklarovanych zavislosti
  for (const item of catalog.modules) {
    const entry = await loadRemote<{ default: FrontendModule }>(`${item.id}/plugin`);
    if (entry?.default?.id !== item.id) throw new ModuleLoadError({ invalidModule: item.id });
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
  return { modules, publicApis };
}
