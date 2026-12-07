import type { FieldDefinition, ResourceDefinition, Row } from "../types";

import { PAGE_SIZE } from "../../api/pagination";
import { queryContent } from "../../api/query-content";
import { useTranslation } from "../../i18n/runtime";
import { searchText } from "../../search";
import { addDays, dateLabel } from "../../time/school";
import { type RowAction, RowActions } from "../../ui/actions/RowActions";
import { AsyncContent } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { toast } from "../../ui/feedback/toast";
import { Panel } from "../../ui/layout/Panel";
import { Pagination } from "../../ui/navigation/Pagination";
import { Dialog } from "../../ui/overlays/Dialog";
import { patchRow, removeRow, request } from "../api";
import { resourceColumns } from "../columns";
import { recordLabel, valueLabels } from "../format";
import { useResourceManager } from "../hooks/useResourceManager";
import { RecordDialog } from "./RecordDialog";
import { RecordSummary } from "./RecordSummary";
import { ResourceCanvas } from "./ResourceCanvas";
import { ResourceHeader } from "./ResourceHeader";
import { WorkflowDialog } from "./WorkflowDialog";

export function ResourceManager({
  resource,
  bound = {},
  readOnly = false,
  onOpen,
  createLabel = resource.createLabel ?? "Přidat",
}: {
  resource: ResourceDefinition;
  bound?: Row;
  readOnly?: boolean;
  onOpen?: (row: Row) => void;
  createLabel?: string;
}) {
  const { t } = useTranslation();
  const {
    workflows,
    can,
    user,
    confirm,
    refresh,
    offset,
    setOffset,
    search,
    setSearch,
    editor,
    setEditor,
    detail,
    setDetail,
    action,
    setAction,
    names,
    query,
  } = useResourceManager({ resource, bound });
  if (!can(resource.permission))
    return (
      <EmptyState title="K této evidenci nemáte oprávnění">Obraťte se na správce školy.</EmptyState>
    );
  const format = (field: FieldDefinition, value: unknown, row?: Row): string => {
    const presentation = row ? resource.getValue?.(field, row) : undefined;
    if (presentation)
      return [presentation.description, presentation.label].filter(Boolean).join(" ");
    const option = field.optionLabels?.[String(value)];
    if (option !== undefined) return option;
    if (value === null || value === undefined) return "—";
    if (field.reference)
      return names[field.reference]?.[String(value)] || t("records.referenceUnavailable");
    if (typeof value === "boolean") return value ? "Ano" : "Ne";
    if (["date", "date-time"].includes(field.type))
      return dateLabel(
        field.exclusiveEnd ? addDays(String(value), -1) : String(value),
        field.type === "date-time",
      );
    if (field.name === "day_of_week")
      return (
        ["Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota", "Neděle"][Number(value) - 1] ??
        String(value)
      );
    if (typeof value === "object")
      return Object.entries(value)
        .map(([key, item]) => `${key}: ${item}`)
        .join(", ");
    return valueLabels[String(value)] ?? String(value);
  };
  const columns = resourceColumns(resource, bound);
  const rows = (query.data ?? []).filter(
    (row) =>
      !search ||
      resource.readFields.some((field) =>
        searchText(format(field, row[field.name], row)).includes(searchText(search)),
      ),
  );
  const actionsFor = (row: Row) =>
    workflows.filter(
      (workflow) =>
        can(workflow.permission) &&
        workflow.resourceId === resource.id &&
        (workflow.isAvailable?.(row) ?? true),
    );
  const locked = (row: Row) => readOnly || !!row.frozen_at || (resource.isLocked?.(row) ?? false);
  const formFields = resource.fields.filter(
    (field) =>
      !Object.hasOwn(bound, field.name) &&
      (editor?.row || !field.patchOnly) &&
      (!editor?.row || resource.patchFields.includes(field.name)) &&
      !["requested_by", "origin"].includes(field.name) &&
      (field.name !== "status" ||
        (!editor?.row && field.required && field.defaultValue === undefined)) &&
      (!editor?.row || (resource.canEditField?.(editor.row, field) ?? true)),
  );
  const renderActions = (row: Row) => {
    const label = recordLabel(resource, row, format) || resource.title;
    const actions: RowAction[] = [];
    if (resource.parsePatch && !onOpen && !locked(row))
      actions.push({ label: "Upravit", onClick: () => setEditor({ row }) });
    for (const workflow of actionsFor(row).filter((item) => !readOnly || item.allowReadOnly))
      actions.push({
        label: workflow.title,
        tone: typeof workflow.tone === "function" ? workflow.tone(row) : workflow.tone,
        onClick: () => setAction({ workflow, row }),
      });
    if (!locked(row) && (resource.canDelete?.(row) ?? true))
      actions.push({
        label: "Odstranit",
        tone: "danger",
        onClick: () =>
          confirm({
            title: "Odstranit záznam?",
            description: `Odstraníte záznam ${label}. Tuto změnu nelze vrátit.`,
            confirmLabel: "Odstranit",
            destructive: true,
            onConfirm: async () => {
              await removeRow(resource, row);
              await refresh();
              toast.success("Záznam byl odstraněn.");
            },
          }),
      });
    return (
      <RowActions
        label={label}
        primary={{
          label: onOpen ? "Otevřít" : "Detail",
          onClick: () => (onOpen ? onOpen(row) : setDetail(row)),
        }}
        actions={actions}
      />
    );
  };
  return (
    <section className="ui-stack min-w-0">
      <Panel padded={false} className="record-workspace">
        <ResourceHeader
          resource={resource}
          createLabel={createLabel}
          description={
            resource.description ??
            (onOpen ? "Otevřete položku a spravujte její obsah na jednom místě." : undefined)
          }
          canCreate={!readOnly}
          onCreate={() => setEditor({})}
          search={search}
          onSearch={setSearch}
        />
        <AsyncContent state={queryContent(query)} onRetry={() => query.refetch()}>
          {(value) =>
            value.status === "ready" && !rows.length ? (
              <EmptyState
                title={
                  search
                    ? "Žádné odpovídající záznamy"
                    : (resource.emptyTitle ?? "Zatím tu nic není")
                }
              >
                {search
                  ? "Změňte hledaný výraz nebo přejděte na jinou stránku."
                  : readOnly || resource.canCreate === false
                    ? (resource.description ??
                      "Záznamy se zobrazí po jejich vytvoření v příslušné agendě.")
                    : `První záznam založíte tlačítkem „${createLabel}“.`}
              </EmptyState>
            ) : (
              <ResourceCanvas
                resource={resource}
                rows={rows}
                columns={columns}
                format={format}
                actions={renderActions}
                pending={value.status === "loading"}
              />
            )
          }
        </AsyncContent>
        {!Object.keys(bound).length && !search.trim() && (
          <Pagination
            label={`Stránkování: ${resource.title}`}
            offset={offset}
            count={query.data?.length ?? 0}
            pageSize={PAGE_SIZE}
            pending={query.isFetching}
            onChange={setOffset}
          />
        )}
      </Panel>
      {editor && (
        <RecordDialog
          title={editor.row ? `Upravit: ${recordLabel(resource, editor.row, format)}` : createLabel}
          fields={formFields}
          initial={editor.row ?? { requested_by: user?.id, ...bound }}
          editing={!!editor.row}
          onClose={() => setEditor(null)}
          onSave={async (body) => {
            if (editor.row && resource.parsePatch) await patchRow(resource, editor.row, body);
            else
              await request("POST", resource.path, {
                body: resource.parseCreate({
                  ...body,
                  ...bound,
                  ...(resource.fields.some((field) => field.name === "requested_by")
                    ? { requested_by: user?.id }
                    : {}),
                }),
              });
            await refresh();
            setEditor(null);
            toast.success("Záznam byl uložen.");
          }}
        />
      )}
      <Dialog open={!!detail} onClose={() => setDetail(null)} title={resource.title} showCancel>
        {detail && <RecordSummary resource={resource} row={detail} format={format} />}
      </Dialog>
      {action && (
        <WorkflowDialog
          workflow={action.workflow}
          row={action.row}
          onClose={() => setAction(null)}
        />
      )}
    </section>
  );
}
