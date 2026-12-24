import type { GenerationPreview, TimetableIssue } from "@bod/api-client/types.gen";

import { DataTable, NavigationButton, useTranslation, ValueText } from "@bod/core";

import { comparisonIssue, type GenerationFindingFilter } from "../review";

const impactAreas = [
  {
    key: "room_transfers",
    code: "room_transfer",
    titleKey: "analysis.room_transfers",
    action: "generator.showTransfers",
  },
  { key: "gaps", code: "gaps", titleKey: "generator.impactGaps", action: "generator.showGaps" },
  {
    key: "late_ends",
    code: "late_end",
    titleKey: "generator.impactLate",
    action: "generator.showLate",
  },
] as const;

// pro dopad preferenci na sestaveni, odlis tvrde podminky.
export function GenerationPreferenceImpact({
  preview,
  issues,
  onFindings,
}: {
  preview?: GenerationPreview;
  issues: TimetableIssue[];
  onFindings: (code: GenerationFindingFilter) => void;
}) {
  const { t } = useTranslation("timetable");
  const unavailable = preview && comparisonIssue(preview);
  const comparable = preview && !unavailable;
  const rows = impactAreas
    .map((area) => {
      const findings = issues.filter((item) => item.code === area.code);
      const after = preview?.after_quality[area.key] ?? {
        teachers: new Set(findings.flatMap((issue) => (issue.teacher_id ? [issue.teacher_id] : [])))
          .size,
        students: new Set(findings.flatMap((issue) => issue.student_ids ?? [])).size,
      };
      return {
        ...area,
        after,
        before: comparable ? preview.before_quality[area.key] : undefined,
        findings,
      };
    })
    .filter(
      (row) =>
        row.findings.length ||
        row.before?.students ||
        row.before?.teachers ||
        row.after.students ||
        row.after.teachers,
    );
  const transfers = rows.find((row) => row.code === "room_transfer")?.findings ?? [];
  const pairCount =
    preview?.after_quality.room_transfer_pairs ??
    new Set(
      transfers.flatMap((issue) =>
        issue.entry_ids?.length === 2 ? [[...issue.entry_ids].sort().join(":")] : [],
      ),
    ).size;
  const compared = (after: number, before?: number | null) => {
    if (before == null || before === after) return <strong>{after}</strong>;
    return (
      <ValueText tone={after < before ? "success" : "warning"}>
        {t("generator.peopleComparison", { before, after })}
      </ValueText>
    );
  };
  if (!rows.length)
    return (
      <>
        <p>{t("generator.emptyImpact")}</p>
        {unavailable && <p>{t(unavailable)}</p>}
      </>
    );
  return (
    <div className="ui-stack gap-2">
      <DataTable
        label={t("generator.peopleTitle")}
        rows={rows}
        getKey={(row) => row.key}
        columns={[
          {
            key: "area",
            label: t("generator.impactArea"),
            render: (row) =>
              row.code === "room_transfer" &&
              (pairCount > 0 || (comparable && preview.before_quality.room_transfer_pairs)) ? (
                <div className="ui-stack gap-1">
                  <span>{t(row.titleKey)}</span>
                  <span className="text-sm font-normal text-(--color-muted-foreground)">
                    {t("generator.transferPairs")}{" "}
                    {compared(
                      pairCount,
                      comparable ? preview.before_quality.room_transfer_pairs : null,
                    )}
                  </span>
                </div>
              ) : (
                t(row.titleKey)
              ),
          },
          {
            key: "students",
            numeric: true,
            label: t("generator.impactStudents"),
            render: (row) => compared(row.after.students, row.before?.students),
          },
          {
            key: "teachers",
            numeric: true,
            label: t("generator.impactTeachersLabel"),
            render: (row) => compared(row.after.teachers, row.before?.teachers),
          },
        ]}
        actions={(row) =>
          row.findings.length ? (
            <NavigationButton
              size="default"
              aria-label={t(row.action)}
              onClick={() => onFindings(row.code)}
            >
              {t("generator.show")}
            </NavigationButton>
          ) : null
        }
      />
      <p className="text-sm text-(--color-muted-foreground)">
        {t(comparable ? "generator.peopleCompared" : "generator.peopleScope")}
      </p>
      {unavailable && <p>{t(unavailable)}</p>}
    </div>
  );
}
