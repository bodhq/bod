import type { ResourceDefinition, WorkflowDefinition } from "./types";

import { createContext, type ReactNode, useContext } from "react";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../i18n/runtime";

interface RecordCatalog {
  resources: ResourceDefinition[];
  workflows: WorkflowDefinition[];
}
const CatalogContext = createContext<RecordCatalog | null>(null);

export function RecordCatalogProvider({
  catalog,
  children,
}: {
  catalog: RecordCatalog;
  children: ReactNode;
}) {
  return <CatalogContext.Provider value={catalog}>{children}</CatalogContext.Provider>;
}
export function useRecordCatalog() {
  useModuleTranslation("core");
  const catalog = useContext(CatalogContext);
  if (!catalog) throw new Error(moduleI18n.t("core:copy.applicationModuleRegistrationIsMissing"));
  return {
    ...catalog,
    getWorkflow: (id: string) => {
      const workflow = catalog.workflows.find((item) => item.id === id);
      if (!workflow) throw new Error(moduleI18n.t("core:copy.unknownOperation", { value0: id }));
      return workflow;
    },
    getResource: (id: string) => {
      const resource = catalog.resources.find((item) => item.id === id);
      if (!resource) throw new Error(moduleI18n.t("core:copy.unknownResource", { value0: id }));
      return resource;
    },
  };
}
