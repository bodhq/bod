import type { SubstitutionPreview } from "@bod/api-client/types.gen";

import {
  DisclosureSummary,
  dateLabel,
  ItemTitle,
  Stack,
  SupportingText,
  useTranslation,
} from "@bod/core";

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
    <Stack>
      {!!preview.checked_dates?.length && (
        <p>
          {t("substitute.checkedDates", {
            dates: preview.checked_dates.map((day) => dateLabel(day)).join(", "),
          })}
        </p>
      )}
      {(changes.introduced.length > 0 ||
        (preview.can_apply && !preview.agenda_impacts?.length)) && (
        <Stack>
          <ItemTitle>{t("substitute.newFindings")}</ItemTitle>
          {changes.introduced.length ? (
            <PlanningIssues issues={errorsFirst(changes.introduced)} />
          ) : preview.can_apply ? (
            <p>{t("substitute.noNewFindings")}</p>
          ) : null}
        </Stack>
      )}
      {!!existingErrors.length && (
        <Stack>
          <ItemTitle>{t("substitute.existingErrors")}</ItemTitle>
          <SupportingText>{t("substitute.existingErrorsHint")}</SupportingText>
          <PlanningIssues issues={existingErrors} />
        </Stack>
      )}
      {!!existingWarnings.length && (
        <details>
          <DisclosureSummary>
            {t("substitute.existingFindings", { count: existingWarnings.length })}
          </DisclosureSummary>
          <Stack>
            <SupportingText>{t("substitute.existingFindingsHint")}</SupportingText>
            <PlanningIssues issues={existingWarnings} />
          </Stack>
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
    </Stack>
  );
}
