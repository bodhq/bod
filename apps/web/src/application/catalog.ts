import type { FrontendModule } from "@bod/core";
import type { ModuleFailure } from "./installed-modules";

import { createContext, useContext } from "react";

export const ModuleCatalog = createContext<{
  modules: FrontendModule[];
  hideSchool?: boolean;
  hideExcuses?: boolean;
  failures: readonly ModuleFailure[];
}>({ modules: [], failures: [] });

export function useModules() {
  return useContext(ModuleCatalog).modules;
}

export function useModuleFailures() {
  return useContext(ModuleCatalog).failures;
}
