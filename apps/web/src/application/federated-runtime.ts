import type { PluginCatalog } from "@bod/core";

import {
  loadRemote,
  preloadRemote,
  registerPlugins,
  registerRemotes,
} from "@module-federation/enhanced/runtime";

import { warnModule } from "./module-diagnostics";

export function prepareRemotes(catalog: PluginCatalog) {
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
  return <T>(id: string, entry: string) => loadRemote<T>(`${id}/${entry}`);
}
