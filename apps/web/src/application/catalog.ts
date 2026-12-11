import type { FrontendModule } from "@bod/core";

import { createContext, useContext } from "react";
export const ModuleCatalog = createContext<FrontendModule[]>([]);
export function useModules() {
  return useContext(ModuleCatalog);
}
