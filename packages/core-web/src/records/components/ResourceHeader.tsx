import type { ReactNode } from "react";
import type { ResourceDefinition } from "../types";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Input } from "../../ui/forms/Input";
import { PanelHeader, PanelToolbar } from "../../ui/layout/Panel";
import { usePageCommands } from "../../ui/navigation/commands";

export function ResourceHeader({
  resource,
  createLabel = resource.createLabel ?? moduleI18n.t("core:copy.add"),
  description = resource.description,
  canCreate = true,
  onCreate,
  search = "",
  onSearch,
  filters,
}: {
  resource: ResourceDefinition;
  createLabel?: string;
  description?: string;
  canCreate?: boolean;
  onCreate?: () => void;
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
  const searchField = (
    <Input
      fieldWidth="standard"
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
        title={resource.title}
        description={description}
        actions={
          showCreate ? (
            <Button disabled={!onCreate} onClick={onCreate}>
              {createLabel}
            </Button>
          ) : undefined
        }
      />
      {filters ? (
        <PanelToolbar compact>
          {filters}
          {searchField}
        </PanelToolbar>
      ) : (
        searchField
      )}
    </div>
  );
}
