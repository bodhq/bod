import type { ImportPreview } from "@bod/api-client/types.gen";

import { DataTable, DetailSection, Pagination, useTranslation } from "@bod/core";
import { useState } from "react";

import { importPageSize } from "../api";
import { isImportField } from "../model";

export function ImportChanges({ plan }: { plan: ImportPreview }) {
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
        rows={changes.slice(offset, offset + importPageSize)}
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
      <Pagination
        offset={offset}
        pageSize={importPageSize}
        count={changes.slice(offset, offset + importPageSize).length}
        total={changes.length}
        onChange={setOffset}
      />
    </DetailSection>
  );
}
