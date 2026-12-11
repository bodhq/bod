import type { AssessmentRead } from "@bod/api-client";

import {
  Button,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  useAuthUser,
  useConfirm,
  usePermissions,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { useTeachingContext } from "../teaching/useTeachingContext";
import { AssessmentForm } from "./AssessmentForm";
import { AssessmentWorksheet } from "./AssessmentWorksheet";
import { useAssessmentActions, usePublishedOutcomes } from "./api";

export function AssessmentDetail({
  assessment,
  onClose,
}: {
  assessment: AssessmentRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const user = useAuthUser();
  const staff = can("grading.write") || can("grading.manage");
  const editable =
    can("grading.manage") || (can("grading.write") && assessment.created_by === user?.id);
  const names = useTeachingContext(assessment.graded_on);
  const actions = useAssessmentActions();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const published = usePublishedOutcomes(
    assessment.id,
    !staff && assessment.status === "published",
  );
  if (editing)
    return (
      <AssessmentForm
        assessment={assessment}
        onClose={() => setEditing(false)}
        onSaved={() => setEditing(false)}
      />
    );
  return (
    <>
      <Panel>
        <PanelHeader
          title={assessment.title}
          description={t("assessmentContext", {
            group: names.groups?.[assessment.group_id] ?? t("unknownGroup"),
            subject: names.subjects?.[assessment.subject_id] ?? t("unknownSubject"),
          })}
          actions={
            <>
              <Button variant="secondary" onClick={onClose}>
                {t("backToAssessments")}
              </Button>
              {editable && assessment.status === "draft" && (
                <>
                  <Button variant="secondary" onClick={() => setEditing(true)}>
                    {t("edit")}
                  </Button>
                  <Button
                    isLoading={actions.isPending}
                    onClick={() =>
                      confirm({
                        title: t("publish"),
                        description: t("publishAssessmentHint"),
                        confirmLabel: t("publish"),
                        onConfirm: () => actions.publish(assessment),
                      })
                    }
                  >
                    {t("publish")}
                  </Button>
                </>
              )}
            </>
          }
        />
        <ValueGroup>
          <DateText value={assessment.graded_on} />
          <ValueText>
            {t("weightValue", {
              weight: new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(
                Number(assessment.weight),
              ),
            })}
          </ValueText>
          <ValueText>{t(assessment.status)}</ValueText>
        </ValueGroup>
        {assessment.status === "draft" && <p>{t("assessmentDraftHint")}</p>}
        {actions.isError && <ErrorState error={actions.error} />}
      </Panel>
      {staff && assessment.status === "published" && (
        <AssessmentWorksheet key={assessment.id} assessment={assessment} />
      )}
      {!staff && assessment.status === "published" && (
        <Panel>
          <PanelHeader title={t("publishedOutcomes")} />
          {published.isPending ? (
            <LoadingState />
          ) : published.isError ? (
            <ErrorState error={published.error} onRetry={published.refetch} />
          ) : !published.data?.length ? (
            <EmptyState title={t("noResult")} />
          ) : (
            <ul>
              {published.data.map((outcome) => (
                <li key={outcome.student_id}>
                  {t(outcome.status)} <DateText value={outcome.published_at} includeTime />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </>
  );
}
