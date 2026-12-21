import { type Stats, unwatchFile, watchFile } from "node:fs";
import { resolve } from "node:path";

import { normalizePath, type Plugin } from "vite";

import { moduleNames, workspace } from "./modules.ts";

export function refreshWorkspace(): Plugin {
  return {
    name: "refresh-workspace-core",
    apply: "serve",
    configureServer(server) {
      const coreSource = `${normalizePath(resolve(workspace, "packages/core-web/src"))}/`;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let moduleTimer: ReturnType<typeof setTimeout> | undefined;
      const moduleManifests = moduleNames.map((name) =>
        resolve(workspace, "modules", name, "web/dist/mf-manifest.json"),
      );
      // hotovy manifest muze pri sestaveni zmizet a vzniknout znovu mimo strom hosta
      const refreshModule = (current: Stats, previous: Stats) => {
        if (!current.size || current.mtimeMs === previous.mtimeMs) return;
        clearTimeout(moduleTimer);
        moduleTimer = setTimeout(() => {
          server.ws.send({ type: "full-reload" });
        }, 250);
      };
      for (const manifest of moduleManifests)
        watchFile(manifest, { interval: 500, persistent: false }, refreshModule);
      // federovane jadro je predkompilovane; zmena zdroje vyzaduje i novou cache
      const refreshCore = (file: string) => {
        if (!normalizePath(file).startsWith(coreSource) || !/\.tsx?$/.test(file)) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          void server.restart(true).catch((error: Error) => {
            server.config.logger.error(error.message);
          });
        }, 250);
      };
      server.watcher.add(coreSource);
      server.watcher.on("change", refreshCore);
      server.httpServer?.once("close", () => {
        clearTimeout(timer);
        clearTimeout(moduleTimer);
        server.watcher.off("change", refreshCore);
        for (const manifest of moduleManifests) unwatchFile(manifest, refreshModule);
      });
    },
  };
}
