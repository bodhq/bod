import type { ResourceDefinition } from "../types";

import { Button } from "../../ui/actions/Button";
import { Input } from "../../ui/forms/Input";
import { PanelHeader } from "../../ui/layout/Panel";

export function ResourceHeader({
  resource,
  createLabel = resource.createLabel ?? "Přidat",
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
        aria-label={`Hledat: ${resource.title}`}
        placeholder="Hledat ve všech záznamech této evidence…"
        value={search}
        disabled={!onSearch}
        onChange={(event) => onSearch?.(event.target.value)}
      />
    </div>
  );
}
