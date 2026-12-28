import type { ReactNode } from "react";
import type { ResourceDefinition } from "../types";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../../i18n/runtime";
import { CreateButton } from "../../ui/actions/CreateButton";
import { Input } from "../../ui/forms/Input";
import { FormGrid } from "../../ui/layout/FormGrid";
import { PanelHeader, PanelToolbar } from "../../ui/layout/Panel";
import { usePageCommands } from "../../ui/navigation/commands";

// pro nazev a akce zdroje, akce radku ponech u zaznamu.
export function ResourceHeader({
  resource,
  headerVariant = "page",
  createLabel = resource.createLabel ?? moduleI18n.t("core:copy.add"),
  description = resource.description,
  canCreate = true,
  onCreate,
  showSearch = true,
  search = "",
  onSearch,
  filters,
}: {
  resource: ResourceDefinition;
  headerVariant?: "page" | "section";
  createLabel?: string;
  description?: string;
  canCreate?: boolean;
  onCreate?: () => void;
  showSearch?: boolean;
  search?: string;
  onSearch?: (value: string) => void;
  filters?: ReactNode;
}) {
  useModuleTranslation("core");
  const showCreate = canCreate && resource.canCreate !== false;
  usePageCommands(
    showCreate && onCreate
      ? [
          {
            id: `create-${resource.id}`,
            title: moduleI18n.t("core:copy.labelValue", {
              label: resource.title,
              value: createLabel,
            }),
            run: onCreate,
          },
        ]
      : undefined,
  );
  const searchField = showSearch && (
    <Input
      type="search"
      fieldWidth={filters ? "standard" : undefined}
      label={
        filters ? moduleI18n.t("core:copy.searchResource", { title: resource.title }) : undefined
      }
      aria-label={moduleI18n.t("core:copy.searchResource", { title: resource.title })}
      placeholder={moduleI18n.t("core:copy.searchAllRecordsInThisResource")}
      value={search}
      disabled={!onSearch}
      onChange={(event) => onSearch?.(event.target.value)}
    />
  );
  return (
    <div className="record-header ui-stack">
      <PanelHeader
        variant={headerVariant}
        title={resource.title}
        description={description}
        actions={
          showCreate ? (
            <CreateButton disabled={!onCreate} onClick={onCreate}>
              {createLabel}
            </CreateButton>
          ) : undefined
        }
      />
      {filters ? (
        <PanelToolbar compact>
          {filters}
          {searchField}
        </PanelToolbar>
      ) : (
        searchField && <FormGrid layout="filters">{searchField}</FormGrid>
      )}
    </div>
  );
}
