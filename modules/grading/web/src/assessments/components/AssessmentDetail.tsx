import type { AssessmentRead } from "@bod/api-client";
import type { useGradebook } from "../../gradebook/hooks/useGradebook";
import type { useTeachingContext } from "../../teaching/hooks/useTeachingContext";

import {
  Badge,
  Button,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  useAuthUser,
  useConfirm,
  usePermissions,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useChildren } from "@bod/school";
import { useState } from "react";

import { AssessmentCoverage } from "../../academic/components/AssessmentCoverage";
import { GradeDetail } from "../../gradebook/components/GradeDetail";
import { GradePreview } from "../../gradebook/components/GradePreview";
import { PolicyReview } from "../../policies/components/PolicyReview";
import { useAssessmentActions, usePublishedOutcomes } from "../api";
import { AssessmentForm, useAssessmentKind } from "./AssessmentForm";
import { AssessmentWorksheet } from "./AssessmentWorksheet";
import { GradeWeightValue, useGradeLabel } from "./GradeWeight";

export function AssessmentDetail({
  assessment,
  names,
  gradeQuery,
}: {
  assessment: AssessmentRead;
  names: ReturnType<typeof useTeachingContext>;
  gradeQuery: ReturnType<typeof useGradebook>["query"];
}) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const kind = useAssessmentKind();
  const label = useGradeLabel();
  const hasMappings = assessment.scale.some((mark) => assessment.scale_values?.[mark] != null);
  const user = useAuthUser();
  const staff = can("grading.write") || can("grading.manage");
  const editable =
    can("grading.manage") || (can("grading.write") && assessment.created_by === user?.id);
  const { children } = useChildren();
  const grades =
    gradeQuery.data?.filter((g) => g.assessment_id === assessment.id && g.status === "published") ??
    [];
  const [gradeId, setGradeId] = useState("");
  const current = grades.find((g) => g.id === gradeId);
  const studentName = (id: string) =>
    children.data?.find((child) => child.student_id === id)?.name ??
    (user?.id === id ? user?.display_name : undefined);
  const actions = useAssessmentActions();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const published = usePublishedOutcomes(
    assessment.id,
    !staff && assessment.status === "published",
  );
  return (
    <>
      {current && (
        <GradeDetail
          grade={current}
          withinAssessment
          records={gradeQuery.data ?? []}
          identity={{
            student: current.student_name ?? studentName(current.student_id) ?? t("myGrades"),
            group: current.group_name ?? names.groups[current.group_id] ?? t("unknownGroup"),
            subject:
              current.subject_name ?? names.subjects[current.subject_id] ?? t("unknownSubject"),
            teacher: current.teacher_name ?? undefined,
          }}
          onClose={() => setGradeId("")}
        />
      )}
      {editing && (
        <AssessmentForm
          assessment={assessment}
          onClose={() => setEditing(false)}
          onSaved={() => setEditing(false)}
        />
      )}
      <Panel>
        <PanelHeader
          variant="page"
          title={assessment.title}
          description={
            [names.groups[assessment.group_id], names.subjects[assessment.subject_id]]
              .filter(Boolean)
              .join(", ") || <DateText value={assessment.graded_on} />
          }
        />
        <PanelToolbar>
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
                    feedback: "published",
                    onConfirm: () => actions.publish(assessment),
                  })
                }
              >
                {t("publish")}
              </Button>
            </>
          )}
        </PanelToolbar>
        <Panel surface="card" stack="compact">
          <ValueGroup>
            <ValueText kind="label">{kind(assessment.kind)}</ValueText>
            <DateText value={assessment.graded_on} />
            <GradeWeightValue weight={assessment.weight} unmapped={!hasMappings} />
            <Badge kind="status">{t(assessment.status)}</Badge>
          </ValueGroup>
          <DetailList
            items={[
              {
                key: "scale",
                label: t("sharedScale"),
                value: assessment.scale
                  .map((mark) =>
                    hasMappings ? label(mark, assessment.scale_values?.[mark]) : mark,
                  )
                  .join(", "),
              },
            ]}
          />
        </Panel>
        {!hasMappings && <p>{t("noMappedMarks")}</p>}
        {can("grading.manage") && assessment.status === "draft" && (
          <PolicyReview key={assessment.revision} record={assessment} />
        )}
        {can("grading.manage") && assessment.status === "published" && (
          <AssessmentCoverage assessment={assessment} />
        )}
        {assessment.status === "draft" && <p>{t("assessmentDraftHint")}</p>}
        {actions.isError && <ErrorState error={actions.error} />}
      </Panel>
      {staff && assessment.status === "published" && (
        <AssessmentWorksheet key={assessment.id} assessment={assessment} />
      )}
      {!staff && assessment.status === "published" && (
        <Panel>
          <PanelHeader title={t("assessmentResults")} />
          {gradeQuery.isPending || published.isPending ? (
            <LoadingState layout="list" />
          ) : (
            <>
              {gradeQuery.isError && (
                <ErrorState error={gradeQuery.error} onRetry={gradeQuery.refetch} />
              )}
              {published.isError && (
                <ErrorState error={published.error} onRetry={published.refetch} />
              )}
              {!gradeQuery.isError &&
              !published.isError &&
              !grades.length &&
              !published.data?.length ? (
                <EmptyState title={t("noResult")} />
              ) : (
                <ul className="ui-plain-list">
                  {grades.map((grade) => (
                    <RecordRow
                      key={grade.id}
                      title={grade.student_name ?? studentName(grade.student_id) ?? t("myGrades")}
                      actions={
                        <GradePreview
                          variant="row"
                          grade={grade}
                          onOpen={() => setGradeId(grade.id)}
                        >
                          <strong>{t("gradeValue", { value: grade.value })}</strong>
                        </GradePreview>
                      }
                    >
                      {grade.comment && <p>{grade.comment}</p>}
                    </RecordRow>
                  ))}
                  {published.data?.map((outcome) => (
                    <RecordRow
                      key={outcome.student_id}
                      title={studentName(outcome.student_id) ?? t("publishedOutcomes")}
                    >
                      <p>
                        {t(outcome.status)} <DateText value={outcome.published_at} includeTime />
                      </p>
                    </RecordRow>
                  ))}
                </ul>
              )}
            </>
          )}
        </Panel>
      )}
    </>
  );
}
