import type { GenerationPreview } from "@bod/api-client/types.gen";

import { DetailList, useTranslation } from "@bod/core";

import { generationRisks } from "../review";

export function GenerationPreferenceImpact({ preview }: { preview: GenerationPreview }) {
  const { t } = useTranslation("timetable");
  const beforeComplete =
    preview.before.workloads.length > 0 &&
    preview.before.workloads.every((row) => row.remaining_periods === 0);
  const afterComplete =
    preview.after.workloads.length > 0 &&
    preview.after.workloads.every((row) => row.remaining_periods === 0);
  const comparable = beforeComplete && afterComplete;
  const preferences = generationRisks(preview.issues).preferences;
  const rows = (["gaps", "late_ends"] as const).flatMap((key) => {
    const findings = preferences.filter(
      (issue) => issue.code === (key === "gaps" ? "gaps" : "late_end"),
    );
    const after = preview.after_quality[key] ?? {
      teachers: new Set(findings.flatMap((issue) => (issue.teacher_id ? [issue.teacher_id] : [])))
        .size,
      students: new Set(findings.flatMap((issue) => issue.student_ids ?? [])).size,
    };
    const before = comparable ? preview.before_quality[key] : undefined;
    return (["students", "teachers"] as const).flatMap((scope) => {
      if (!after[scope] && !before?.[scope]) return [];
      return [
        {
          key: `${key}:${scope}`,
          label: t(`generator.people.${key}.${scope}`),
          value: before
            ? t("generator.peopleComparison", { before: before[scope], after: after[scope] })
            : after[scope],
        },
      ];
    });
  });
  if (!rows.length) return null;
  return (
    <div className="ui-stack">
      <DetailList items={rows} />
      <p>{t("generator.peopleScope")}</p>
      {!afterComplete ? (
        <p>{t("generator.incompleteCandidate")}</p>
      ) : !beforeComplete ? (
        <p>{t("generator.incompleteBaseline")}</p>
      ) : null}
    </div>
  );
}
