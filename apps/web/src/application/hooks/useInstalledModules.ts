import { type ModuleDefinition, matchesNavigationPath, type PluginCatalog } from "@bod/core";
import { useEffect, useState } from "react";

import { type LoadedModules, loadModules, ModuleLoadError } from "../installed-modules";

interface ModuleState {
  source?: PluginCatalog;
  definitions: ModuleDefinition[];
  loaded?: LoadedModules;
  error?: ModuleLoadError["reason"] | "unknown";
}

const empty: ModuleState = { definitions: [] };

export function useInstalledModules(source: PluginCatalog | undefined) {
  const [state, setState] = useState<ModuleState>(empty);

  useEffect(() => {
    if (!source) return;
    let active = true;
    void loadModules(source, (definitions) => {
      if (!active) return;
      const href = definitions.at(-1)?.navigation.href;
      if (
        definitions.length === source.modules.length ||
        (href && matchesNavigationPath(window.location.pathname, href))
      ) {
        setState({ source, definitions });
      }
    }).then(
      (loaded) => {
        if (active) setState({ source, loaded, definitions: loaded.modules });
      },
      (error: unknown) => {
        if (!active) return;
        setState((previous) => ({
          source,
          definitions: previous.source === source ? previous.definitions : [],
          error: error instanceof ModuleLoadError ? error.reason : "unknown",
        }));
      },
    );
    return () => {
      active = false;
    };
  }, [source]);

  // pri vymene katalogu nesmime ani na jeden snimek vykreslit puvodni agendy
  return state.source === source ? state : empty;
}
