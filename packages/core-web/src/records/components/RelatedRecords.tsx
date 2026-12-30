import type { ReactNode } from "react";
import type { Row } from "../types";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { List } from "lucide-react";
import { useState } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { SupportingText } from "../../ui/layout/Flow";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { ViewSwitcher } from "../../ui/navigation/ViewSwitcher";
import { Dialog } from "../../ui/overlays/Dialog";
import { patchRow } from "../api";
import { useRecordCatalog } from "../catalog";
import { rowLabel } from "../format";
import { useWorkspaceRefresh } from "../hooks/useWorkspaceRefresh";
import { recordQueries } from "../queries";
import { RecordDialog } from "./RecordDialog";
import { ResourceManager } from "./ResourceManager";

export interface RelatedSection {
  id: string;
  parentField: string;
  parentFields?: Record<string, string>;
  title?: string;
  createLabel?: string;
  children?: RelatedSection[];
}

// A relationship has one entry point: open its parent, then work with its children.
// pro vazby aktualniho zaznamu, pro vyber nove vazby pouzij RecordPicker.
export function RelatedRecords({
  resourceId,
  sections,
  bound = {},
  readOnly = false,
  searchMode = "always",
  createLabel,
  headerVariant = "section",
  renderSection,
  renderList,
}: {
  resourceId: string;
  sections: RelatedSection[];
  bound?: Row;
  readOnly?: boolean;
  searchMode?: "always" | "multiple";
  createLabel?: string;
  headerVariant?: "page" | "section";
  renderList?: (rows: Row[], menu: (row: Row) => ReactNode, open: (row: Row) => void) => ReactNode;
  renderSection?: (section: RelatedSection, parent: Row, readOnly: boolean) => ReactNode;
}) {
  useModuleTranslation("core");
  const { getResource } = useRecordCatalog();
  const resource = getResource(resourceId);
  const can = usePermissions();
  const refresh = useWorkspaceRefresh();
  const [selection, setSelected] = useState<Row | null>(null);
  const [tab, setTab] = useState("");
  const [editing, setEditing] = useState(false);
  const available = sections.filter((section) => can(getResource(section.id).permission));
  const section = available.find((item) => item.id === tab) ?? available[0];
  const client = useQueryClient();
  const accessible = section && can(resource.permission);
  const item = recordQueries.item(resource, accessible ? selection : null, editing);
  const current = useQuery(item);
  const selected = resource.detailFromList ? selection : current.data;
  const locked =
    readOnly ||
    !!selected?.frozen_at ||
    (selected ? (resource.isLocked?.(selected) ?? false) : false);
  const open = (row: Row) => {
    setSelected(row);
    setTab("");
  };
  const list = (
    <ResourceManager
      headerVariant={headerVariant}
      resource={resource}
      searchMode={searchMode}
      bound={bound}
      readOnly={readOnly}
      onOpen={accessible ? open : undefined}
      renderList={
        accessible && renderList ? (rows, menu) => renderList(rows, menu, open) : undefined
      }
      createLabel={createLabel}
    />
  );
  if (!selection || !accessible) return list;
  const close = () => setSelected(null);
  if (!selected || current.isError)
    return (
      <>
        {list}
        <Dialog showCancel open size="workspace" title={resource.title} onClose={close}>
          {current.isError ? (
            <ErrorState error={current.error} onRetry={() => current.refetch()} />
          ) : (
            <LoadingState layout="detail" />
          )}
        </Dialog>
      </>
    );
  const childBound = {
    [section.parentField]: selected.id ?? selected.code,
    ...Object.fromEntries(
      Object.entries(section.parentFields ?? {}).map(([childKey, parentKey]) => [
        childKey,
        selected[parentKey],
      ]),
    ),
  };
  const child = getResource(section.id);
  return (
    <>
      {list}
      <Dialog showCancel open size="workspace" title={rowLabel(selected)} onClose={close}>
        <section className="ui-stack">
          <Panel stack>
            <PanelHeader
              title={resource.title}
              actions={
                !locked &&
                resource.parsePatch && (
                  <Button variant="secondary" onClick={() => setEditing(true)}>
                    {moduleI18n.t("core:copy.editDetails")}
                  </Button>
                )
              }
            />
            {locked && (
              <SupportingText>
                {moduleI18n.t("core:copy.thisVersionIsLockedItsDataIs")}
              </SupportingText>
            )}
            {available.length > 1 && (
              <ViewSwitcher
                label={moduleI18n.t("core:copy.contentsOf", { title: resource.title })}
                value={section.id}
                onChange={setTab}
                items={available.map((item) => ({
                  id: item.id,
                  title: item.title ?? getResource(item.id).title,
                  icon: getResource(item.id).icon ?? List,
                }))}
              />
            )}
          </Panel>
          {renderSection ? (
            renderSection(section, selected, locked)
          ) : section.children ? (
            <RelatedRecords
              key={section.id}
              resourceId={section.id}
              sections={section.children}
              bound={childBound}
              readOnly={locked}
              createLabel={section.createLabel}
            />
          ) : (
            <ResourceManager
              headerVariant="section"
              key={section.id}
              resource={child}
              bound={childBound}
              readOnly={locked}
              createLabel={section.createLabel}
            />
          )}
          {editing && !locked && (
            <RecordDialog
              title={moduleI18n.t("core:copy.editResource", { title: resource.title })}
              editing
              initial={selected}
              fields={resource.fields.filter(
                (field) =>
                  resource.patchFields.includes(field.name) &&
                  !Object.hasOwn(bound, field.name) &&
                  !["status", "origin"].includes(field.name),
              )}
              onClose={() => setEditing(false)}
              onSave={async (body) => {
                if (!resource.parsePatch) return;
                const saved = await patchRow(resource, selected, body);
                if (!resource.detailFromList) client.setQueryData(item.queryKey, saved);
                setSelected(saved);
                await refresh();
                setEditing(false);
              }}
            />
          )}
        </section>
      </Dialog>
    </>
  );
}
