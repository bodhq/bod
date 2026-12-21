import type { FrontendModule, ModuleDefinition, PluginCatalog } from "@bod/core";

import { loadRemote, preloadRemote, registerRemotes } from "@module-federation/enhanced/runtime";

import { version } from "../../package.json";
import { collectModuleExtensions } from "./module-extensions";

// jazyk uctu muze dorazit az po chybe katalogu, proto prekladame az pri vykresleni
export class ModuleLoadError extends Error {
  constructor(readonly reason: "catalog" | "versionMismatch" | "updating") {
    super(reason);
  }
}

export interface LoadedModules {
  modules: FrontendModule[];
  failures: ModuleFailure[];
  extensions: Record<string, unknown>;
  publicApis: ReadonlyMap<string, unknown>;
}

interface ModuleFailure {
  href: string;
  title: string;
  dependency?: string;
}

// runtime muze pri nedostupnem manifestu ponechat pozadavek bez vysledku
const entryTimeout = 8_000;

async function loadEntry<T>(id: string, entry: "public" | "definition" | "plugin") {
  let timer: number | undefined;
  try {
    return await Promise.race([
      loadRemote<T>(`${id}/${entry}`),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("module_timeout")), entryTimeout);
      }),
    ]);
  } catch (error) {
    console.warn("module_load_failed", { id, entry, error });
    return null;
  } finally {
    window.clearTimeout(timer);
  }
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
  if (!catalog.modules.length)
    return { modules: [], failures: [], extensions: {}, publicApis: new Map() };
  registerRemotes(catalog.modules.map((item) => ({ name: item.id, entry: item.entry })));
  const publicApis = new Map<string, unknown>();
  const definitions: ModuleDefinition[] = [];
  const failures: ModuleFailure[] = [];
  const fail = (item: PluginCatalog["modules"][number], dependency?: string) => {
    const definition = definitions.find((entry) => entry.id === item.id);
    failures.push({
      href: definition?.navigation.href ?? `/app/${item.id}`,
      title: item.title,
      dependency: catalog.modules.find((entry) => entry.id === dependency)?.title ?? dependency,
    });
    publicApis.delete(item.id);
  };
  // prednacteni je jen optimalizace, o dostupnosti rozhoduje konkretni vstup
  void preloadRemote(
    catalog.modules.map((item) => ({
      nameOrAlias: item.id,
      exposes: ["definition", "plugin", "public"],
      resourceCategory: "sync",
    })),
  ).catch((error) => console.warn("module_preload_failed", error));
  for (const item of catalog.modules) {
    const missing = item.requires.find((id) => !publicApis.has(id));
    if (missing) {
      fail(item, missing);
      continue;
    }
    const api = await loadEntry<unknown>(item.id, "public");
    const entry = api
      ? await loadEntry<{ definition: ModuleDefinition }>(item.id, "definition")
      : null;
    if (entry?.definition?.id !== item.id) {
      fail(item);
      continue;
    }
    publicApis.set(item.id, api);
    definitions.push(entry.definition);
    onDefinitions?.([...definitions]);
  }
  const modules: FrontendModule[] = [];
  // katalog API uz radi moduly podle deklarovanych zavislosti
  for (const item of catalog.modules) {
    if (!publicApis.has(item.id)) continue;
    const missing = item.requires.find((id) => !publicApis.has(id));
    if (missing) {
      fail(item, missing);
      continue;
    }
    const entry = await loadEntry<{ default: FrontendModule }>(item.id, "plugin");
    if (entry?.default?.id !== item.id) {
      fail(item);
      continue;
    }
    modules.push(entry.default);
  }
  return { modules, failures, publicApis, extensions: collectModuleExtensions(modules, catalog) };
}
