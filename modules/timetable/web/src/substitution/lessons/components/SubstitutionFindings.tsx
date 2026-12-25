import type { SubstitutionPreview } from "@bod/api-client/types.gen";

import { DisclosureSummary, dateLabel, useTranslation } from "@bod/core";

import { PlanningIssues } from "../../../planning/analysis/components/PlanningIssues";

export function SubstitutionFindings({ preview }: { preview: SubstitutionPreview }) {
  const { t } = useTranslation("timetable");
  const changes = preview.issue_changes;
  const errorsFirst = (issues: SubstitutionPreview["issues"]) => [
    ...issues.filter((issue) => issue.severity === "error"),
    ...issues.filter((issue) => issue.severity !== "error"),
  ];
  if (!changes)
    return preview.issues.length ? <PlanningIssues issues={errorsFirst(preview.issues)} /> : null;
  const existingErrors = changes.existing.filter((issue) => issue.severity === "error");
  const existingWarnings = changes.existing.filter((issue) => issue.severity !== "error");
  return (
    <div className="ui-stack">
      {!!preview.checked_dates?.length && (
        <p>
          {t("substitute.checkedDates", {
            dates: preview.checked_dates.map((day) => dateLabel(day)).join(", "),
          })}
        </p>
      )}
      {(changes.introduced.length > 0 ||
        (preview.can_apply && !preview.agenda_impacts?.length)) && (
        <div className="ui-stack">
          <h3>{t("substitute.newFindings")}</h3>
          {changes.introduced.length ? (
            <PlanningIssues issues={errorsFirst(changes.introduced)} />
          ) : preview.can_apply ? (
            <p>{t("substitute.noNewFindings")}</p>
          ) : null}
        </div>
      )}
      {!!existingErrors.length && (
        <div className="ui-stack">
          <h3>{t("substitute.existingErrors")}</h3>
          <p>{t("substitute.existingErrorsHint")}</p>
          <PlanningIssues issues={existingErrors} />
        </div>
      )}
      {!!existingWarnings.length && (
        <details>
          <DisclosureSummary>
            {t("substitute.existingFindings", { count: existingWarnings.length })}
          </DisclosureSummary>
          <div className="ui-stack">
            <p>{t("substitute.existingFindingsHint")}</p>
            <PlanningIssues issues={existingWarnings} />
          </div>
        </details>
      )}
      {!!changes.resolved.length && (
        <details>
          <DisclosureSummary>
            {t("substitute.resolvedFindings", { count: changes.resolved.length })}
          </DisclosureSummary>
          <PlanningIssues issues={changes.resolved} resolved />
        </details>
      )}
    </div>
  );
}
