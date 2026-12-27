import type { FrontendModule, ModuleDefinition, PluginCatalog } from "@bod/core";

import {
  loadRemote,
  preloadRemote,
  registerPlugins,
  registerRemotes,
} from "@module-federation/enhanced/runtime";

import { version } from "../../package.json";
import { validDefinition, validPlugin } from "./module-contract";
import { warnModule } from "./module-diagnostics";
import { collectModuleExtensions } from "./module-extensions";
import { pendingModulePath } from "./module-links";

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

export interface ModuleFailure {
  id: string;
  href: string;
  title: string;
  stage: "public" | "definition" | "plugin" | "dependency";
  dependencyId?: string;
}

// runtime muze pri nedostupnem manifestu ponechat pozadavek bez vysledku
const entryTimeout = 8_000;
const timeout = Symbol("module_timeout");

async function loadEntry<T>(id: string, entry: "public" | "definition" | "plugin") {
  let timer: number | undefined;
  try {
    return await Promise.race([
      loadRemote<T>(`${id}/${entry}`),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(timeout), entryTimeout);
      }),
    ]);
  } catch (error) {
    warnModule({ code: "module_load_failed", id, entry, timeout: error === timeout });
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function prepareRemotes(catalog: PluginCatalog) {
  // prednacteni musi mit stejny rezim jako importy JS a CSS ve Vite
  registerPlugins([
    {
      name: "bod-module-preload",
      createLink({ attrs }) {
        if (attrs?.rel !== "preload") return;
        if (attrs.as === "script" || attrs.as === "style") attrs.crossorigin ??= "anonymous";
      },
    },
  ]);
  registerRemotes(catalog.modules.map((item) => ({ name: item.id, entry: item.entry })));
  // prednacteni je jen optimalizace, o dostupnosti rozhoduje konkretni vstup
  void preloadRemote(
    catalog.modules.map((item) => ({
      nameOrAlias: item.id,
      exposes: ["definition", "plugin", "public"],
      resourceCategory: "sync",
    })),
  ).catch(() => warnModule({ code: "module_preload_failed" }));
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
  prepareRemotes(catalog);
  const publicApis = new Map<string, unknown>();
  const definitions = new Map<string, ModuleDefinition>();
  const failures: ModuleFailure[] = [];
  const fail = (
    item: PluginCatalog["modules"][number],
    stage: ModuleFailure["stage"],
    dependencyId?: string,
  ) => {
    const definition = definitions.get(item.id);
    failures.push({
      id: item.id,
      stage,
      dependencyId,
      href: definition?.navigation.href ?? pendingModulePath(item.id),
      title: item.title,
    });
    publicApis.delete(item.id);
  };
  for (const item of catalog.modules) {
    const missing = item.requires.find((id) => !publicApis.has(id));
    if (missing) {
      fail(item, "dependency", missing);
      continue;
    }
    const api = await loadEntry<unknown>(item.id, "public");
    if (!api) {
      fail(item, "public");
      continue;
    }
    const entry = await loadEntry<{ definition: ModuleDefinition }>(item.id, "definition");
    if (!validDefinition(entry?.definition, item.id)) {
      fail(item, "definition");
      continue;
    }
    publicApis.set(item.id, api);
    definitions.set(item.id, entry.definition);
    onDefinitions?.([...definitions.values()]);
  }
  const modules: FrontendModule[] = [];
  // katalog API uz radi moduly podle deklarovanych zavislosti
  for (const item of catalog.modules) {
    if (!publicApis.has(item.id)) continue;
    const missing = item.requires.find((id) => !publicApis.has(id));
    if (missing) {
      fail(item, "dependency", missing);
      continue;
    }
    const entry = await loadEntry<{ default: FrontendModule }>(item.id, "plugin");
    const definition = definitions.get(item.id);
    if (!definition || !validPlugin(entry?.default, definition)) {
      fail(item, "plugin");
      continue;
    }
    modules.push(entry.default);
  }
  return { modules, failures, publicApis, extensions: collectModuleExtensions(modules, catalog) };
}
