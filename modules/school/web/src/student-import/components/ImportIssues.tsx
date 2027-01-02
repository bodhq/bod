import type { ImportPreview } from "@bod/api-client/types.gen";

import { clampPageOffset, DataTable, DetailSection, MoreRows, useTranslation } from "@bod/core";
import { useState } from "react";

import { importPageSize } from "../api";
import { isImportField } from "../model";

export function ImportIssues({ issues }: { issues: ImportPreview["issues"] }) {
  const { t } = useTranslation("school");
  const [offset, setOffset] = useState(0);
  const start = clampPageOffset(offset, issues.length, importPageSize);
  const rows = issues.slice(0, start + importPageSize);
  return (
    <DetailSection title={t("import.fixIssues")}>
      <DataTable
        label={t("import.fixIssues")}
        rows={rows}
        getKey={(issue) => `${issue.section}:${issue.row}:${issue.field}:${issue.code}`}
        columns={[
          {
            key: "row",
            label: t("import.row"),
            render: (issue) => String(issue.row + 1),
          },
          {
            key: "field",
            label: t("import.field"),
            render: (issue) =>
              issue.field === "role"
                ? t("profiles.role")
                : issue.field && isImportField(issue.field)
                  ? t(`import.field.${issue.field}`)
                  : (issue.field ?? t("import.wholeRow")),
          },
          {
            key: "problem",
            label: t("import.problem"),
            render: (issue) =>
              t(
                issue.code === "invalid_field"
                  ? "import.invalidField"
                  : issue.code === "AUTH_FORBIDDEN"
                    ? "import.permissionIssue"
                    : "import.invalidRow",
              ),
          },
        ]}
      />
      <MoreRows
        offset={start}
        pageSize={importPageSize}
        total={issues.length}
        onChange={setOffset}
      />
    </DetailSection>
  );
}
