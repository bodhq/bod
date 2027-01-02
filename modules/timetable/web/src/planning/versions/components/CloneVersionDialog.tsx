import type { Row, WorkflowDefinition } from "@bod/core";

import { RecordDialog, useTranslation, useWorkspaceRefresh } from "@bod/core";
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
  const { t } = useTranslation("timetable");
  const [source] = useState(() => ({ id: version.id, plan: version.teaching_plan_id, revision }));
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
        if (
          source.id !== version.id ||
          source.plan !== version.teaching_plan_id ||
          source.revision !== revision
        )
          throw new Error(t("commands.changed"));
        const result = await command(
          `${workflow.id}:${version.id}`,
          source.revision,
          { name: String(values.name ?? ""), plan_name: String(values.plan_name ?? "") },
          (body) => versionApi.clone({ path: { version_id: String(version.id) }, body }),
        );
        if (
          !result.id ||
          result.id === source.id ||
          !result.teaching_plan_id ||
          result.teaching_plan_id === source.plan ||
          result.status !== "draft"
        )
          throw new Error(t("commands.changed"));
        await refresh();
        onComplete(result as Row);
        onClose();
      }}
    />
  );
}
