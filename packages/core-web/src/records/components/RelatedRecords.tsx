import type { ReactNode } from "react";
import type { Row } from "../types";

import { List } from "lucide-react";
import { useState } from "react";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { ViewSwitcher } from "../../ui/navigation/ViewSwitcher";
import { patchRow } from "../api";
import { useRecordCatalog } from "../catalog";
import { rowLabel } from "../format";
import { usePermissions, useWorkspaceRefresh } from "../hooks";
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
export function RelatedRecords({
  resourceId,
  sections,
  bound = {},
  readOnly = false,
  createLabel,
  renderSection,
}: {
  resourceId: string;
  sections: RelatedSection[];
  bound?: Row;
  readOnly?: boolean;
  createLabel?: string;
  renderSection?: (section: RelatedSection, parent: Row, readOnly: boolean) => ReactNode;
}) {
  useModuleTranslation("core");
  const { getResource } = useRecordCatalog();
  const resource = getResource(resourceId);
  const can = usePermissions();
  const refresh = useWorkspaceRefresh();
  const [selected, setSelected] = useState<Row | null>(null);
  const [tab, setTab] = useState("");
  const [editing, setEditing] = useState(false);
  const available = sections.filter((section) => can(getResource(section.id).permission));
  const section = available.find((item) => item.id === tab) ?? available[0];
  const locked =
    readOnly ||
    !!selected?.frozen_at ||
    (selected ? (resource.isLocked?.(selected) ?? false) : false);
  if (!selected || !section)
    return (
      <ResourceManager
        resource={resource}
        bound={bound}
        readOnly={readOnly}
        onOpen={
          available.length
            ? (row) => {
                setSelected(row);
                setTab("");
              }
            : undefined
        }
        createLabel={createLabel}
      />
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
    <section className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={rowLabel(selected)}
          eyebrow={resource.title}
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>
                {moduleI18n.t("core:copy.backTo")}
                {resource.title.toLocaleLowerCase("cs")}
              </Button>
              {!locked && resource.parsePatch && (
                <Button variant="secondary" onClick={() => setEditing(true)}>
                  {moduleI18n.t("core:copy.editDetails")}
                </Button>
              )}
            </>
          }
        />
        {locked && (
          <p className="text-sm text-(--color-muted-foreground)">
            {moduleI18n.t("core:copy.thisVersionIsLockedItsDataIs")}
          </p>
        )}
      </Panel>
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
          key={section.id}
          resource={child}
          bound={childBound}
          readOnly={locked}
          createLabel={section.createLabel}
        />
      )}
      {editing && (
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
            setSelected(saved);
            await refresh();
            setEditing(false);
          }}
        />
      )}
    </section>
  );
}
