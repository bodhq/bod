import type { ImportPreview } from "@bod/api-client/types.gen";

import { DataTable, DetailList, DetailSection, MoreRows, useTranslation } from "@bod/core";
import { useState } from "react";

import { importPageSize } from "../api";
import { isImportField } from "../model";

// pro nahled dopadu importu, nepotvrzuj automaticky pri otevreni.
export function ImportChanges({ plan }: { plan: ImportPreview }) {
  const { t } = useTranslation("school");
  const [offset, setOffset] = useState(0);
  const updates = plan.identity_updates ?? [];
  const counts = plan.changes;
  return (
    <>
      {counts && (
        <DetailSection title={t("import.impact")}>
          <DetailList
            items={(["added", "changed", "skipped", "unresolved"] as const).map((key) => ({
              key,
              label: t(`import.impact.${key}`),
              value: String(counts[key]),
            }))}
          />
        </DetailSection>
      )}
      {!!updates.length && (
        <DetailSection title={t("import.names")}>
          <DataTable
            label={t("import.names")}
            rows={updates.slice(0, offset + importPageSize)}
            getKey={(update) => `${update.section}:${update.row}`}
            columns={[
              {
                key: "row",
                label: t("import.row"),
                render: (update) =>
                  `${t(update.section === "parents" ? "import.type.parent" : "import.type.student")} · ${update.row + 1}`,
              },
              {
                key: "before",
                label: t("import.before"),
                render: (update) =>
                  [update.before_first_name, update.before_last_name].filter(Boolean).join(" ") ||
                  t("import.notSet"),
              },
              {
                key: "after",
                label: t("import.after"),
                render: (update) =>
                  [update.after_first_name, update.after_last_name].filter(Boolean).join(" ") ||
                  t("import.notSet"),
              },
            ]}
          />
          <MoreRows
            offset={offset}
            pageSize={importPageSize}
            total={updates.length}
            onChange={setOffset}
          />
        </DetailSection>
      )}
      <GrantChanges plan={plan} />
    </>
  );
}

function GrantChanges({ plan }: { plan: ImportPreview }) {
  const { t } = useTranslation("school");
  const [offset, setOffset] = useState(0);
  const changes = (plan.grant_replacements ?? []).flatMap((replacement) => [
    ...Object.entries(replacement.after)
      .filter(([field, value]) => value !== replacement.before[field])
      .map(([field, value]) => ({
        key: `${replacement.row}:${field}`,
        row: replacement.row,
        field: field === "source" ? "grant_source" : field,
        before: replacement.before[field],
        after: value,
      })),
    {
      key: `${replacement.row}:reason`,
      row: replacement.row,
      field: "replacement_reason",
      before: null,
      after: replacement.reason,
    },
  ]);
  if (!changes.length) return null;
  function valueText(value: unknown) {
    if (value === null || value === undefined) return t("import.notSet");
    if (typeof value === "boolean") return t(value ? "import.yes" : "import.no");
    if (value === "parent" || value === "legal_guardian" || value === "authorized_contact")
      return t(`import.relationship.${value}`);
    return String(value);
  }
  return (
    <DetailSection title={t("import.grantChanges")}>
      <DataTable
        label={t("import.grantChanges")}
        rows={changes.slice(0, offset + importPageSize)}
        getKey={(change) => change.key}
        columns={[
          { key: "row", label: t("import.row"), render: (change) => String(change.row + 1) },
          {
            key: "field",
            label: t("import.field"),
            render: (change) =>
              isImportField(change.field) ? t(`import.field.${change.field}`) : change.field,
          },
          {
            key: "before",
            label: t("import.before"),
            render: (change) => valueText(change.before),
          },
          { key: "after", label: t("import.after"), render: (change) => valueText(change.after) },
        ]}
      />
      <MoreRows
        offset={offset}
        pageSize={importPageSize}
        total={changes.length}
        onChange={setOffset}
      />
    </DetailSection>
  );
}
