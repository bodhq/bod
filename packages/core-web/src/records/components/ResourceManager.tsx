import type { ReactNode } from "react";
import type { FieldDefinition, ResourceDefinition, Row } from "../types";

import { queryContent } from "../../api/query-content";
import { i18n as moduleI18n, useTranslation } from "../../i18n/runtime";
import { addDays, dateLabel } from "../../time/school";
import { type RowAction, RowActions } from "../../ui/actions/RowActions";
import { AsyncContent } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { toast } from "../../ui/feedback/toast";
import { Stack } from "../../ui/layout/Flow";
import { Panel } from "../../ui/layout/Panel";
import { LoadMore } from "../../ui/navigation/LoadMore";
import { Dialog } from "../../ui/overlays/Dialog";
import { searchText } from "../../ui/search";
import { patchRow, request } from "../api";
import { resourceColumns } from "../columns";
import { recordLabel, valueLabels } from "../format";
import { useRemoveRecord } from "../hooks/useRemoveRecord";
import { type DetailSelection, useResourceManager } from "../hooks/useResourceManager";
import { RecordDialog } from "./RecordDialog";
import { RecordSummary } from "./RecordSummary";
import { ResourceCanvas } from "./ResourceCanvas";
import { ResourceHeader } from "./ResourceHeader";
import { WorkflowDialog } from "./WorkflowDialog";

// pro spravu jednoho typu zaznamu, pro samotny vyber pouzij RecordPicker.
export function ResourceManager({
  resource,
  headerVariant = "page",
  bound = {},
  readOnly = false,
  searchMode = "always",
  onOpen,
  onCreate,
  renderList,
  detailContent,
  detailSelection,
  showDetailAfterSave = false,
  filters,
  createLabel = resource.createLabel ?? moduleI18n.t("core:copy.add"),
}: {
  resource: ResourceDefinition;
  headerVariant?: "page" | "section";
  bound?: Row;
  readOnly?: boolean;
  searchMode?: "always" | "multiple" | "none";
  onOpen?: (row: Row) => void;
  onCreate?: () => void;
  detailSelection?: DetailSelection;
  // vlastni seznam zachova detail i povolene akce prostrednictvim nabidky radku
  renderList?: (rows: Row[], menu: (row: Row) => ReactNode) => ReactNode;
  detailContent?: (row: Row) => ReactNode;
  showDetailAfterSave?: boolean;
  filters?: ReactNode;
  createLabel?: string;
}) {
  const { t } = useTranslation();
  const removeRecord = useRemoveRecord();
  const {
    workflows,
    can,
    user,
    confirm,
    refresh,

    search,
    setSearch,
    editor,
    setEditor,
    detail,
    current,
    record,
    setDetail,
    action,
    setAction,
    names,
    query,
  } = useResourceManager({ resource, bound, detailSelection });
  if (!can(resource.permission))
    return (
      <EmptyState title={moduleI18n.t("core:copy.youDoNotHavePermissionToAccess")}>
        {moduleI18n.t("core:copy.contactASchoolAdministrator")}
      </EmptyState>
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
    if (typeof value === "boolean") return value ? t("copy.yes") : t("copy.no");
    if (["date", "date-time"].includes(field.type))
      return dateLabel(
        field.exclusiveEnd ? addDays(String(value), -1) : String(value),
        field.type === "date-time",
      );
    if (field.name === "day_of_week")
      return (
        [
          moduleI18n.t("core:copy.monday"),
          moduleI18n.t("core:copy.tuesday"),
          moduleI18n.t("core:copy.wednesday"),
          moduleI18n.t("core:copy.thursday"),
          moduleI18n.t("core:copy.friday"),
          moduleI18n.t("core:copy.saturday"),
          moduleI18n.t("core:copy.sunday"),
        ][Number(value) - 1] ?? String(value)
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
  const editing = editor?.row && record;
  const placeholder = current.isError ? (
    <ErrorState error={current.error} onRetry={() => current.refetch()} />
  ) : !record ? (
    <LoadingState layout="detail" />
  ) : editor?.row && locked(record) ? (
    <EmptyState title={t("copy.thisVersionIsLockedItsDataIs")} />
  ) : null;
  const formFields = resource.fields.filter(
    (field) =>
      !Object.hasOwn(bound, field.name) &&
      (editor?.row || !field.patchOnly) &&
      (!editor?.row || resource.patchFields.includes(field.name)) &&
      !["requested_by", "origin"].includes(field.name) &&
      (field.name !== "status" ||
        (!editor?.row && field.required && field.defaultValue === undefined)) &&
      (!editing || (resource.canEditField?.(editing, field) ?? true)),
  );
  const renderActions = (row: Row, menuOnly = false) => {
    const label = recordLabel(resource, row, format) || resource.title;
    const actions: RowAction[] = [];
    if (resource.parsePatch && !onOpen && !locked(row))
      actions.push({ label: moduleI18n.t("core:copy.edit"), onClick: () => setEditor({ row }) });
    for (const workflow of actionsFor(row).filter((item) => !readOnly || item.allowReadOnly))
      actions.push({
        label: workflow.title,
        tone: typeof workflow.tone === "function" ? workflow.tone(row) : workflow.tone,
        onClick: () => setAction({ workflow, row }),
      });
    if (!locked(row) && (resource.canDelete?.(row) ?? true))
      actions.push({
        label: moduleI18n.t("core:copy.delete"),
        tone: "danger",
        onClick: () =>
          confirm({
            title: moduleI18n.t("core:copy.deleteRecord"),
            description: moduleI18n.t("core:copy.recordWillBeDeletedThisCannotBe", {
              value0: label,
            }),
            confirmLabel: moduleI18n.t("core:copy.delete"),
            destructive: true,
            onConfirm: async () => {
              await removeRecord(resource, row);
              toast.success(moduleI18n.t("core:copy.recordDeleted"));
            },
          }),
      });
    const primary = {
      label: onOpen ? moduleI18n.t("core:copy.open") : t("copy.detail"),
      onClick: () => (onOpen ? onOpen(row) : setDetail(row)),
    };
    return menuOnly ? (
      <RowActions label={label} actions={[primary, ...actions]} />
    ) : (
      <RowActions label={label} primary={primary} actions={actions} />
    );
  };
  return (
    <section className="ui-stack min-w-0">
      <Panel padded={false} className="record-workspace">
        <ResourceHeader
          headerVariant={headerVariant}
          resource={resource}
          createLabel={createLabel}
          description={
            resource.description ??
            (onOpen ? moduleI18n.t("core:copy.openAnItemToManageItsContents") : undefined)
          }
          canCreate={!readOnly}
          onCreate={onCreate ?? (() => setEditor({}))}
          showSearch={
            searchMode !== "none" &&
            (searchMode === "always" ||
              !!search ||
              !!query.continuation.hasMore ||
              (query.data?.length ?? 0) > 1)
          }
          search={search}
          onSearch={setSearch}
          filters={filters}
        />
        <AsyncContent state={queryContent(query)} onRetry={() => query.refetch()}>
          {(value) =>
            value.status === "ready" && !rows.length ? (
              <EmptyState
                title={
                  search
                    ? moduleI18n.t("core:copy.noMatchingRecords")
                    : (resource.emptyTitle ?? moduleI18n.t("core:copy.nothingHereYet"))
                }
              >
                {search
                  ? moduleI18n.t("core:copy.changeTheSearchOrGoToAnother")
                  : readOnly || resource.canCreate === false
                    ? (resource.description ??
                      moduleI18n.t("core:copy.recordsAppearAfterTheyAreCreatedIn"))
                    : moduleI18n.t("core:copy.createTheFirstRecordWithTheButton", {
                        value0: createLabel,
                      })}
              </EmptyState>
            ) : renderList ? (
              value.status === "loading" ? (
                <LoadingState layout="list" />
              ) : (
                renderList(rows, (row) => renderActions(row, true))
              )
            ) : (
              <ResourceCanvas
                resource={resource}
                rows={rows}
                columns={columns}
                format={format}
                actions={(row) => renderActions(row)}
                pending={value.status === "loading"}
              />
            )
          }
        </AsyncContent>
        {!Object.keys(bound).length && !search.trim() && <LoadMore {...query.continuation} />}
      </Panel>
      {editor && (
        <RecordDialog
          title={
            editor.row
              ? t("copy.editResource", {
                  title: recordLabel(resource, editing ?? editor.row, format),
                })
              : createLabel
          }
          placeholder={editor.row ? placeholder : undefined}
          fields={formFields}
          initial={editing ?? { requested_by: user?.id, ...bound }}
          editing={!!editor.row}
          onClose={() => setEditor(null)}
          onSave={async (body) => {
            let saved: Row;
            if (editor.row) {
              if (!editing || locked(editing)) return;
              saved = await patchRow(resource, editing, body);
            } else
              saved = await request<Row>("POST", resource.path, {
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
            if (showDetailAfterSave) setDetail(saved);
            toast.success(moduleI18n.t("core:copy.recordSaved"));
          }}
        />
      )}
      <Dialog
        open={!!detail}
        onClose={() => setDetail(null)}
        title={resource.title}
        showCancel
        size={detailContent ? "wide" : undefined}
      >
        {detail &&
          (placeholder ??
            (record && (
              <Stack>
                <RecordSummary resource={resource} row={record} format={format} />
                {detailContent?.(record)}
              </Stack>
            )))}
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
