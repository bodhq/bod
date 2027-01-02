import { createHash } from "node:crypto";
import { readdirSync, readFileSync, type Stats, unwatchFile, watchFile } from "node:fs";
import { resolve } from "node:path";

import { normalizePath, type Plugin } from "vite";

import { moduleNames, workspace } from "./modules.ts";

// Vite zahrnuje názvy pluginů do klíče optimalizace. Změny mezi dvěma
// spuštěními serveru jinak nechávají v cache staré exporty sdíleného jádra.
function coreRevision(root: string) {
  const hash = createHash("sha256");
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" }).sort()) {
    if (/\.tsx?$/.test(file)) hash.update(file).update(readFileSync(resolve(root, file)));
  }
  return hash.digest("hex").slice(0, 12);
}

export function refreshWorkspace(): Plugin {
  const coreSource = `${normalizePath(resolve(workspace, "packages/core-web/src"))}/`;
  return {
    name: `refresh-workspace-core-${coreRevision(coreSource)}`,
    apply: "serve",
    configureServer(server) {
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
