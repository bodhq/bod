import type {
  GenerationPreview,
  GenerationResult,
  TimetableIssue,
} from "@bod/api-client/types.gen";

import {
  Button,
  ContentColumns,
  DetailList,
  DetailSection,
  RecordRow,
  useTranslation,
  ValueText,
} from "@bod/core";

import { analysisCs } from "../../analysis/messages";
import { type GenerationFindingFilter, generationImpact, generationReviewState } from "../review";
import { GenerationPreferenceImpact } from "./GenerationPreferenceImpact";

export function GenerationReadiness({
  preview,
  result,
  resultRevision,
  currentRevision,
  onFindings,
}: {
  preview: GenerationPreview;
  result: GenerationResult;
  resultRevision: string | null;
  currentRevision: string | undefined;
  onFindings: (code?: GenerationFindingFilter) => void;
}) {
  const { t } = useTranslation("timetable");
  const { risks, stale, outdated, blocked, unknown } = generationReviewState(
    preview,
    result,
    resultRevision,
    currentRevision,
  );
  const impact = generationImpact(preview);
  const codes = [...new Set(risks.unknown.map((issue) => issue.code))];
  const preferences = [...new Set(risks.preferences.map((issue) => issue.code))];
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
    <ContentColumns layout="paired">
      <DetailSection title={t("generator.readinessTitle")}>
        <p>
          <ValueText tone={blocked ? "danger" : unknown ? "warning" : "success"}>
            {t(
              outdated
                ? "generator.resultChanged"
                : stale
                  ? "generator.previewStale"
                  : blocked
                    ? "generator.notReady"
                    : unknown
                      ? "generator.reviewNeeded"
                      : "generator.requiredChecksPassed",
            )}
          </ValueText>
        </p>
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
        <GenerationPreferenceImpact preview={preview} />
        {!!preferences.length && (
          <>
            <p>{t("generator.preferencesRemain", { areas: preferences.map(label).join(", ") })}</p>
            <Button variant="secondary" onClick={() => onFindings("preferences")}>
              {t("generator.inspectPreference")}
            </Button>
          </>
        )}
      </DetailSection>
      <DetailSection title={t("generator.impactTitle")}>
        <p>{t("generator.targetDraft", { version: preview.after.version.name })}</p>
        <DetailList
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
        {!!impact.groups.length && (
          <p>
            {t(impact.groups.length > 6 ? "generator.impactGroupsMore" : "generator.impactGroups", {
              names: impact.groups.slice(0, 6).join(", "),
              count: impact.groups.length,
            })}
          </p>
        )}
        {!impact.changed && !impact.added && !impact.removed && (
          <p>{t("generator.noPlacementChanges")}</p>
        )}
        <p>{t("generator.publishSeparate")}</p>
      </DetailSection>
    </ContentColumns>
  );
}
