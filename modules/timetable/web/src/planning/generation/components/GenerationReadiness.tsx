import type {
  GenerationPreview,
  GenerationResult,
  TimetableIssue,
} from "@bod/api-client/types.gen";

import {
  Badge,
  Button,
  ContentColumns,
  DetailList,
  DetailSection,
  RecordRow,
  useTranslation,
  ValueText,
} from "@bod/core";

import { cs as analysisCs } from "../../../i18n/planning/analysis";
import {
  comparisonIssue,
  type GenerationFindingFilter,
  generationImpact,
  generationReviewState,
  type PlacementDifference,
} from "../review";
import { GenerationPreferenceImpact } from "./GenerationPreferenceImpact";

export function GenerationReadiness({
  preview,
  changes,
  result,
  resultRevision,
  currentRevision,
  onFindings,
  active,
}: {
  preview: GenerationPreview;
  changes: PlacementDifference[];
  result: GenerationResult;
  resultRevision: string | null;
  currentRevision: string | undefined;
  active: boolean;
  onFindings: (code?: GenerationFindingFilter) => void;
}) {
  const { t, i18n } = useTranslation("timetable");
  const number = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 });
  const { risks, stale, outdated, blocked, unknown } = generationReviewState(
    preview,
    result,
    resultRevision,
    currentRevision,
  );
  const impact = generationImpact(preview, changes);
  const attention =
    risks.errors.length > 0 || !result.complete || (blocked && !active && !stale && !outdated);
  const codes = [...new Set(risks.unknown.map((issue) => issue.code))];
  const preferences = [...new Set(risks.preferences.map((issue) => issue.code))].filter(
    (code) => !["room_transfer", "gaps", "late_end"].includes(code),
  );
  const label = (code: TimetableIssue["code"]) => {
    const key = `analysis.${code}`;
    return key in analysisCs ? t(key as "analysis.otherFinding") : t("analysis.otherFinding");
  };
  const riskMessage = (code: TimetableIssue["code"]) =>
    t(
      code === "transfer_time_unknown"
        ? "generator.riskTransfers"
        : code === "teacher_qualification_unknown"
          ? "generator.riskQualifications"
          : code === "room_missing"
            ? "generator.riskRooms"
            : ["empty_group", "group_composition_unknown"].includes(code)
              ? "generator.riskMembership"
              : "generator.riskOther",
    );
  return (
    <>
      <ContentColumns layout="paired">
        <DetailSection
          title={t(stale || outdated ? "generator.archivedChecks" : "generator.readinessTitle")}
        >
          {!stale && !outdated && (
            <p>
              <Badge kind="status" tone={attention ? "danger" : unknown ? "warning" : "success"}>
                {t(
                  attention
                    ? "generator.notReady"
                    : unknown
                      ? "generator.reviewNeeded"
                      : "generator.requiredChecksPassed",
                )}
              </Badge>
            </p>
          )}
          {!!risks.errors.length && (
            <Button variant="secondary" tone="danger" onClick={() => onFindings("errors")}>
              {t("generator.reviewBlocking")}
            </Button>
          )}
          {!!codes.length && (
            <ul className="ui-plain-list">
              {codes.map((code) => (
                <RecordRow
                  key={code}
                  title={label(code)}
                  actions={
                    <Button variant="secondary" onClick={() => onFindings(code)}>
                      {t("generator.checkRisk")}
                    </Button>
                  }
                >
                  <p>{riskMessage(code)}</p>
                </RecordRow>
              ))}
            </ul>
          )}
          {unknown && !codes.length && <p>{t("generator.riskOther")}</p>}
          {!!preferences.length && (
            <>
              <DetailList
                items={[
                  {
                    key: "preferences",
                    label: t("generator.preferencesRemain"),
                    value: preferences.map(label).join(", "),
                  },
                ]}
              />
              <div className="page-actions">
                <Button variant="secondary" onClick={() => onFindings("preferences")}>
                  {t("generator.inspectPreference")}
                </Button>
              </div>
            </>
          )}
        </DetailSection>
        <DetailSection
          title={t(stale || outdated ? "generator.archivedComparison" : "generator.impactTitle")}
        >
          {!stale && !outdated && (
            <p>{t("generator.targetDraft", { version: preview.after.version.name })}</p>
          )}
          <DetailList
            layout="columns"
            items={[
              { key: "changed", label: t("generator.impactChanged"), value: impact.changed },
              ...(impact.added
                ? [{ key: "added", label: t("generator.impactAdded"), value: impact.added }]
                : []),
              ...(impact.removed
                ? [{ key: "removed", label: t("generator.impactRemoved"), value: impact.removed }]
                : []),
              { key: "teachers", label: t("generator.impactTeachers"), value: impact.teachers },
            ]}
          />
          {!comparisonIssue(preview) && (
            <DetailList
              layout="summary"
              items={(["soft_penalty", "gap_penalty", "late_end_penalty"] as const).map((key) => {
                const before = preview.before_quality[key];
                const after = preview.after_quality[key];
                return {
                  key,
                  label: t(`generator.quality.${key}`),
                  value: (
                    <ValueText
                      tone={after === before ? "neutral" : after < before ? "success" : "warning"}
                    >
                      {t("generator.beforeAfter", {
                        before: number.format(before),
                        after: number.format(after),
                      })}
                    </ValueText>
                  ),
                };
              })}
            />
          )}
          {!!impact.groups.length && (
            <p>
              {t(
                impact.groups.length > 6 ? "generator.impactGroupsMore" : "generator.impactGroups",
                {
                  names: impact.groups.slice(0, 6).join(", "),
                  count: impact.groups.length,
                },
              )}
            </p>
          )}
          {!impact.changed && !impact.added && !impact.removed && (
            <p>{t("generator.noPlacementChanges")}</p>
          )}
          {!stale && !outdated && <p>{t("generator.publishSeparate")}</p>}
        </DetailSection>
      </ContentColumns>
      <GenerationPreferenceImpact
        preview={preview}
        issues={preview.issues}
        onFindings={onFindings}
      />
    </>
  );
}
