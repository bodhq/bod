import type { ClassificationIssue } from "@bod/api-client";

import { DetailList, TextContent, useTranslation, ValueText } from "@bod/core";

import { formatWeight } from "../../assessments/components/GradeWeight";

const knownIssues = [
  "classification_previous_revision_required",
  "classification_correction_reason_required",
  "classification_unpublished_grades",
  "classification_unpublished_outcomes",
  "classification_approved_policy_required",
  "classification_value_not_allowed",
  "classification_roster_empty",
  "classification_already_closed",
  "classification_decision_missing",
  "classification_decision_evidence_stale",
  "grading_policy_constraints_required",
  "grading_policy_version_already_approved",
  "grading_policy_scope_overlap",
] as const;

// pro nalezy kontroly, historii rozhodnuti zobraz samostatne.
export function ReviewIssues({
  issues,
  names,
}: {
  issues: Pick<ClassificationIssue, "code" | "student_id">[];
  names?: Map<string, string>;
}) {
  const { t } = useTranslation("grading");
  const groups = new Map<string, Set<string>>();
  for (const { code, student_id } of issues) {
    const students = groups.get(code) ?? new Set<string>();
    if (student_id) students.add(student_id);
    groups.set(code, students);
  }
  if (!groups.size) return null;
  return (
    <ul className="ui-plain-list" aria-live="polite">
      {[...groups].map(([code, ids]) => {
        const label = knownIssues.find((item) => item === code) ?? "reviewUnavailable";
        const students = Array.from(ids, (id) => names?.get(id)).filter(Boolean);
        return (
          <li key={code}>
            <ValueText tone="danger">{t(label)}</ValueText>
            {!!ids.size && (
              <p>
                {t("affectedStudents", { count: ids.size })}
                {students.length ? ` (${students.join(", ")})` : ""}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function formatAverage(value: string, language: string) {
  return new Intl.NumberFormat(language, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

export function Evidence({ data }: { data: Record<string, unknown> | null }) {
  const { t, i18n } = useTranslation("grading");
  const summary = data?.summary as Record<string, unknown> | undefined;
  if (!summary) return null;
  const rows = Array.isArray(summary.contributions) ? summary.contributions : [];
  if (!rows.length) return <p>{t("noDecisionAverage")}</p>;
  return (
    <DetailList
      layout="summary"
      items={[
        {
          key: "average",
          label: t("decisionAverage"),
          value:
            typeof summary.average === "string"
              ? formatAverage(summary.average, i18n.language)
              : t("noDecisionAverage"),
        },
        {
          key: "marks",
          label: t("includedGrades"),
          value: rows.length ? (
            <TextContent>
              {rows
                .map((row) =>
                  t("decisionMark", { value: row.value, weight: formatWeight(String(row.weight)) }),
                )
                .join(", ")}
            </TextContent>
          ) : (
            t("noDecisionAverage")
          ),
        },
      ]}
    />
  );
}
