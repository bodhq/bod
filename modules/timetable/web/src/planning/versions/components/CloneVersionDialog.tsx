import type { Row, WorkflowDefinition } from "@bod/core";

import { RecordDialog, useWorkspaceRefresh } from "@bod/core";
import { useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { versionApi } from "../api";

export function CloneVersionDialog({
  workflow,
  version,
  revision,
  onClose,
  onComplete,
}: {
  workflow: WorkflowDefinition;
  version: Row;
  revision: string;
  onClose: () => void;
  onComplete: (result: Row) => void;
}) {
  const command = usePlanningCommand(),
    refresh = useWorkspaceRefresh();
  const [originalRevision] = useState(revision);
  return (
    <RecordDialog
      title={workflow.title}
      description={workflow.description}
      fields={workflow.fields}
      initial={workflow.defaults?.(version) ?? {}}
      useScopeDefaults={false}
      label={workflow.title}
      onClose={onClose}
      onSave={async (values) => {
        const result = await command(
          `${workflow.id}:${version.id}`,
          originalRevision,
          { name: String(values.name ?? ""), plan_name: String(values.plan_name ?? "") },
          (body) => versionApi.clone({ path: { version_id: String(version.id) }, body }),
        );
        await refresh();
        onComplete(result as Row);
        onClose();
      }}
    />
  );
}
