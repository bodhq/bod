import type { ResourceDefinition } from "../types";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Input } from "../../ui/forms/Input";
import { PanelHeader } from "../../ui/layout/Panel";

export function ResourceHeader({
  resource,
  createLabel = resource.createLabel ?? moduleI18n.t("core:copy.add"),
  description = resource.description,
  canCreate = true,
  onCreate,
  search = "",
  onSearch,
}: {
  resource: ResourceDefinition;
  createLabel?: string;
  description?: string;
  canCreate?: boolean;
  onCreate?: () => void;
  search?: string;
  onSearch?: (value: string) => void;
}) {
  useModuleTranslation("core");
  return (
    <div className="record-header ui-stack">
      <PanelHeader
        title={resource.title}
        description={description}
        actions={
          canCreate && resource.canCreate !== false ? (
            <Button disabled={!onCreate} onClick={onCreate}>
              {createLabel}
            </Button>
          ) : undefined
        }
      />
      <Input
        fieldWidth="standard"
        aria-label={moduleI18n.t("core:copy.searchResource", { title: resource.title })}
        placeholder={moduleI18n.t("core:copy.searchAllRecordsInThisResource")}
        value={search}
        disabled={!onSearch}
        onChange={(event) => onSearch?.(event.target.value)}
      />
    </div>
  );
}
