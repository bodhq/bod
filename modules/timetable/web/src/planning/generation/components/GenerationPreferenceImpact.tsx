import type { GenerationPreview, TimetableIssue } from "@bod/api-client/types.gen";

import {
  DataTable,
  DetailSection,
  NavigationButton,
  ProgressMeter,
  RecordRow,
  Stack,
  SupportingText,
  useTranslation,
  ValueText,
} from "@bod/core";

import { findingTitleKey, isPreferenceFinding } from "../../analysis/findings";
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
  const { t, i18n } = useTranslation("timetable");
  const totals = new Map<TimetableIssue["code"], number>();
  for (const issue of issues) {
    if (!isPreferenceFinding(issue) || !issue.penalty) continue;
    totals.set(issue.code, (totals.get(issue.code) ?? 0) + issue.penalty);
  }
  const drivers = [...totals].sort((a, b) => b[1] - a[1]);
  const total = drivers.reduce((sum, [, cost]) => sum + cost, 0);
  const percent = new Intl.NumberFormat(i18n.resolvedLanguage, {
    style: "percent",
    maximumFractionDigits: 1,
  });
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
  return (
    <Stack spacing="compact">
      {!rows.length ? (
        <>
          <p>{t("generator.emptyImpact")}</p>
          {unavailable && <p>{t(unavailable)}</p>}
        </>
      ) : (
        <Stack spacing="related">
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
                    <Stack spacing="label">
                      <span>{t(row.titleKey)}</span>
                      <SupportingText as="span">
                        {t("generator.transferPairs")}{" "}
                        {compared(
                          pairCount,
                          comparable ? preview.before_quality.room_transfer_pairs : null,
                        )}
                      </SupportingText>
                    </Stack>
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
          <SupportingText>
            {t(comparable ? "generator.peopleCompared" : "generator.peopleScope")}
          </SupportingText>
          {unavailable && <p>{t(unavailable)}</p>}
        </Stack>
      )}
      {total > 0 && (
        <DetailSection title={t("generator.costDrivers")}>
          <SupportingText>{t("generator.costHint")}</SupportingText>
          <ul className="ui-plain-list">
            {drivers.map(([code, value]) => {
              const label = t(findingTitleKey({ code }));
              const share = t("generator.costShare", { percent: percent.format(value / total) });
              return (
                <RecordRow
                  key={code}
                  title={label}
                  metadata={share}
                  actions={
                    <NavigationButton
                      size="default"
                      aria-label={t("generator.inspectRule", { rule: label })}
                      onClick={() => onFindings(code)}
                    >
                      {t("generator.show")}
                    </NavigationButton>
                  }
                >
                  <ProgressMeter label={label} value={value} max={total} />
                </RecordRow>
              );
            })}
          </ul>
        </DetailSection>
      )}
    </Stack>
  );
}
