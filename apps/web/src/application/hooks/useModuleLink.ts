import { useModules } from "../catalog";
import { moduleLink, pendingModulePath } from "../module-links";

export function useModuleLink() {
  const modules = useModules();
  return (id: string, query?: string) =>
    moduleLink(modules, id, query) ?? pendingModulePath(id, query);
}
