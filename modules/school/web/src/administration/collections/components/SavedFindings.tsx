import type { ReportIssue } from "@bod/api-client";

import { useTranslation } from "@bod/core";

import { reportIssueKey } from "../../../i18n/report-issues";

export function SavedFindings({ issues }: { issues: ReportIssue[] }) {
  const { t } = useTranslation("school");
  const grouped = new Map<string, number>();
  for (const issue of issues) {
    const key = [
      issue.severity === "warning" ? t("report.warning") : t("report.issue"),
      issue.field,
      t(reportIssueKey(issue.code)),
    ]
      .filter(Boolean)
      .join(" / ");
    grouped.set(key, (grouped.get(key) ?? 0) + 1);
  }
  return grouped.size ? (
    <ul>
      {[...grouped].map(([key, count]) => (
        <li key={key}>{t("report.finding", { key, count })}</li>
      ))}
    </ul>
  ) : null;
}
