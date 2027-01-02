import type { ResourceDefinition, WorkflowDefinition } from "./types";

import { createContext, type ReactNode, useContext, useMemo } from "react";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../i18n/runtime";

interface RecordCatalog {
  resources: ResourceDefinition[];
  workflows: WorkflowDefinition[];
}

const CatalogContext = createContext<ReturnType<typeof indexCatalog> | null>(null);

export function RecordCatalogProvider({
  catalog,
  children,
}: {
  catalog: RecordCatalog;
  children: ReactNode;
}) {
  const value = useMemo(() => indexCatalog(catalog), [catalog]);
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useRecordCatalog() {
  useModuleTranslation("core");
  const catalog = useContext(CatalogContext);
  if (!catalog) throw new Error(moduleI18n.t("core:copy.applicationModuleRegistrationIsMissing"));
  return catalog;
}

function indexCatalog(catalog: RecordCatalog) {
  const workflows = new Map(catalog.workflows.map((item) => [item.id, item] as const).reverse());
  const resources = new Map(catalog.resources.map((item) => [item.id, item] as const).reverse());
  return {
    ...catalog,
    getWorkflow: (id: string) => {
      const workflow = workflows.get(id);
      if (!workflow) throw new Error(moduleI18n.t("core:copy.unknownOperation", { value0: id }));
      return workflow;
    },
    getResource: (id: string) => {
      const resource = resources.get(id);
      if (!resource) throw new Error(moduleI18n.t("core:copy.unknownResource", { value0: id }));
      return resource;
    },
  };
}
