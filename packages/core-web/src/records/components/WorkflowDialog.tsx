import type { FieldDefinition, Row, WorkflowDefinition } from "../types";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../../i18n/runtime";
import { toast } from "../../ui/feedback/toast";
import { request } from "../api";
import { useWorkspaceRefresh } from "../hooks/useWorkspaceRefresh";
import { RecordDialog } from "./RecordDialog";

// pro ohraniceny krok postupu, pro rozsahle postupy pouzij dialog velikosti workspace.
export function WorkflowDialog({
  workflow,
  row = {},
  onClose,
  onComplete,
}: {
  workflow: WorkflowDefinition;
  row?: Row;
  onClose: () => void;
  onComplete?: (result: unknown) => void;
}) {
  useModuleTranslation("core");
  const refresh = useWorkspaceRefresh();
  const identity: Row = {
    ...row,
    version_id: row.id,
    plan_id: row.id,
    division_id: row.id,
    entry_id: row.id,
    request_id: row.request_id,
    record_id: row.attendance_record_id,
  };
  const pathFields: FieldDefinition[] = [...workflow.path.matchAll(/\{([^}]+)\}/g)]
    .map((match) => match[1] ?? "")
    .filter((key) => !identity[key])
    .map((key) => ({
      name: key,
      label:
        key === "record_id"
          ? moduleI18n.t("core:copy.attendanceIdentifier")
          : key === "entry_id"
            ? moduleI18n.t("core:copy.recordIdentifier")
            : moduleI18n.t("core:copy.requestIdentifier"),
      type: "uuid",
      required: true,
      nullable: false,
    }));
  return (
    <RecordDialog
      operation="action"
      title={workflow.title}
      description={workflow.description}
      fields={[...pathFields, ...workflow.fields]}
      useScopeDefaults={false}
      initial={workflow.defaults?.(row) ?? {}}
      onClose={onClose}
      label={workflow.title}
      submitTone={workflow.tone}
      onSave={async (values) => {
        const path = workflow.path.replace(/\{([^}]+)\}/g, (_, key: string) =>
          encodeURIComponent(String(identity[key] ?? values[key])),
        );
        const body = Object.fromEntries(
          workflow.fields
            .filter((field) => values[field.name] !== undefined)
            .map((field) => [field.name, values[field.name]]),
        );
        const result = await request(
          workflow.method === "put" ? "PUT" : "POST",
          path,
          workflow.fields.length ? { body: workflow.parse(body) } : {},
        );
        await refresh();
        onComplete?.(result);
        toast.success(moduleI18n.t("core:copy.changeSaved"));
        onClose();
      }}
    />
  );
}
