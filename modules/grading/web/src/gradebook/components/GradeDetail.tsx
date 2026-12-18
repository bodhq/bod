import type { GradeRead } from "@bod/api-client";

import {
  AsyncList,
  addDays,
  Button,
  ButtonLink,
  DateText,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordAttachments,
  RecordRow,
  RecordShareButton,
  TextContent,
  useAuthUser,
  useExtension,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useState } from "react";

import { AcademicTools } from "../../academic/views/AcademicTools";
import { GradeAverage } from "../../assessments/components/GradeAverage";
import { GradeWeightValue } from "../../assessments/components/GradeWeight";
import { DecisionHistory } from "../../classification/components/Decisions";
import { GradeExceptions } from "../../policies/components/GradeExceptions";
import { PolicyReview } from "../../policies/components/PolicyReview";
import { Retakes } from "../../retakes/components/Retakes";
import { useGradeActions, useGradeHistory } from "../api";
import { GradeChangeForm } from "./GradeForms";
export function GradeDetail({
  grade,
  records,
  identity,
  onClose,
  withinAssessment = false,
}: {
  grade: GradeRead;
  withinAssessment?: boolean;
  records: GradeRead[];
  identity: { student: string; subject: string; group: string; teacher?: string };
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const { t: coreT } = useTranslation();
  const can = usePermissions();
  const timetable = useExtension("records.lesson-choice");
  const user = useAuthUser();
  const schedule = new URLSearchParams({ den: grade.graded_on, scheduleView: "day" });
  if (schoolRole(user) === "parent") schedule.set("student", grade.student_id);
  const actions = useGradeActions();
  const [tools, setTools] = useQueryValue("gradeTools");
  const academic =
    can("grading.write") || can("grading.manage") || can("grading.adjustments.manage");

  const [change, setChange] = useState<"correct" | "withdraw" | null>(null);
  const editable = can("grading.write") && (grade.created_by === user?.id || can("grading.manage"));
  const history = useGradeHistory(grade.id, editable);
  if (tools && academic)
    return (
      <AcademicTools
        grade={grade}
        identity={identity}
        area={tools}
        onAreaChange={setTools}
        onClose={() => setTools("")}
      />
    );
  if (change)
    return <GradeChangeForm grade={grade} mode={change} onClose={() => setChange(null)} />;
  return (
    <div className="ui-stack">
      <Panel>
        <PanelHeader
          title={grade.assessment_title ?? identity.subject}
          description={[
            identity.student,
            identity.group,
            grade.assessment_title ? identity.subject : null,
          ]
            .filter(Boolean)
            .join(", ")}
          actions={
            <Button variant="secondary" onClick={onClose}>
              {coreT("common.close")}
            </Button>
          }
        />
        <div className="grading-toolbar">
          <ValueGroup>
            <ValueText>
              <strong className="grading-result-value">{grade.value}</strong>
            </ValueText>
            <GradeWeightValue
              weight={grade.weight}
              unmapped={grade.scale_values?.[grade.value] == null}
            />
            <DateText value={grade.graded_on} />
            <ValueText>{t(grade.status)}</ValueText>
          </ValueGroup>
          <div className="page-actions">
            {editable && (
              <>
                {grade.status === "draft" && (
                  <Button
                    isLoading={actions.isPending}
                    onClick={() =>
                      actions
                        .publish(grade.id, { expected_revision: grade.revision })
                        .catch(() => {})
                    }
                  >
                    {t("publish")}
                  </Button>
                )}
                {grade.status !== "withdrawn" && (
                  <>
                    <Button
                      variant="secondary"
                      disabled={actions.isPending}
                      onClick={() => setChange("correct")}
                    >
                      {t("edit")}
                    </Button>
                    <Button
                      variant="secondary"
                      tone="danger"
                      disabled={actions.isPending}
                      onClick={() => setChange("withdraw")}
                    >
                      {t("withdraw")}
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
        {actions.isError && <ErrorState error={actions.error} />}
        {grade.comment && (
          <DetailSection title={t("comment")}>
            <TextContent>{grade.comment}</TextContent>
          </DetailSection>
        )}

        <DetailList
          layout="columns"
          items={[
            {
              key: "period",
              label: t("period"),
              value: (
                <>
                  <DateText value={grade.period_from} />
                  {" – "}
                  <DateText value={addDays(grade.period_to, -1)} />
                </>
              ),
            },
            ...(identity.teacher
              ? [{ key: "teacher", label: t("teacher"), value: identity.teacher }]
              : []),
            {
              key: "created",
              label: t("createdAt"),
              value: <DateText value={grade.created_at} includeTime />,
            },
          ]}
        />
        {grade.scale_values?.[grade.value] == null && <p>{t("noNumericValue")}</p>}
        {grade.assessment_id && <p>{t("sharedGrade")}</p>}
        {can("grading.manage") && grade.status === "draft" && (
          <PolicyReview key={grade.revision} record={grade} />
        )}

        {((grade.assessment_id && !withinAssessment) || (!!timetable && can("timetable.read"))) && (
          <div className="page-actions">
            {grade.assessment_id && !withinAssessment && (
              <ButtonLink
                variant="secondary"
                href={`/app/grading?area=assessments&assessment=${encodeURIComponent(grade.assessment_id)}`}
              >
                {t("assessmentLink")}
              </ButtonLink>
            )}
            {!!timetable && can("timetable.read") && (
              <ButtonLink variant="secondary" href={`/app/timetable?${schedule}`}>
                {t("daySchedule")}
              </ButtonLink>
            )}
          </div>
        )}
        <GradeAverage grade={grade} records={records} />
        {can("grading.read") && !academic && <DecisionHistory scope={grade} />}
        {can("grading.policy.override") && <GradeExceptions grade={grade} />}
        {editable && <Retakes grade={grade} />}
        <RecordAttachments
          sourceType="student_grades"
          sourceId={grade.id}
          editable={editable}
          sourceLabel={identity.subject}
        />
        <div className="page-actions">
          {academic && (
            <Button variant="secondary" onClick={() => setTools("drafts")}>
              {t("academic.open")}
            </Button>
          )}
          <RecordShareButton
            sourceType="student_grades"
            sourceId={grade.id}
            title={[identity.student, identity.subject, grade.value, t(grade.status)].join(", ")}
            status={grade.status}
          />
        </div>
        {editable && (
          <>
            <h3>{t("history")}</h3>
            <AsyncList
              state={queryContent(history)}
              onRetry={() => history.refetch()}
              label={t("history")}
              empty={<EmptyState title={t("empty")} />}
              getKey={(r) => r.id}
              className="ui-plain-list"
            >
              {(item) =>
                item.status === "loading" ? (
                  <RecordRow pending />
                ) : (
                  <RecordRow title={item.data.reason}>
                    <p>{String(item.data.data.value ?? "")}</p>
                    {item.data.data.weight != null && (
                      <p>
                        <GradeWeightValue weight={String(item.data.data.weight)} />
                      </p>
                    )}
                    <DateText value={item.data.created_at} includeTime />
                  </RecordRow>
                )
              }
            </AsyncList>
            <Pagination
              offset={history.offset}
              count={history.data?.length ?? 0}
              pending={history.isFetching}
              onChange={history.setOffset}
            />
          </>
        )}
      </Panel>
    </div>
  );
}
