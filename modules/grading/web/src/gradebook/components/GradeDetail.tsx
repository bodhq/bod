import type { GradeRead } from "@bod/api-client";

import {
  AsyncList,
  Badge,
  Button,
  DateText,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  ItemTitle,
  LoadMore,
  NavigationButton,
  NavigationLink,
  Panel,
  PanelHeader,
  queryContent,
  RecordAttachments,
  RecordRow,
  RecordShareButton,
  Stack,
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
import { GradePeriodText } from "../../assessments/components/GradePeriodText";
import { GradeWeightValue } from "../../assessments/components/GradeWeight";
import { PublishedGradeSource } from "../../assignment-links/components/PublishedGradeSource";
import { DecisionHistory } from "../../classification/components/Decisions";
import { GradeExceptions } from "../../policies/components/GradeExceptions";
import { PolicyReview } from "../../policies/components/PolicyReview";
import { Retakes } from "../../retakes/components/Retakes";
import { useGradeActions, useGradeHistory } from "../api";
import { GradeChangeForm } from "./GradeForms";

// pro detail jednoho hodnoceni, pro souhrn pouzij GradeSummary.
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
  if (change && editable && grade.status !== "withdrawn")
    return <GradeChangeForm grade={grade} mode={change} onClose={() => setChange(null)} />;
  return (
    <Stack>
      <Panel>
        <PanelHeader
          variant="page"
          title={grade.assessment_title ?? identity.subject}
          description={[
            identity.student,
            identity.group,
            grade.assessment_title ? identity.subject : null,
          ]
            .filter(Boolean)
            .join(", ")}
          actions={
            <NavigationButton size="default" onClick={onClose}>
              {coreT("common.close")}
            </NavigationButton>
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
            <Badge kind="status">{t(grade.status)}</Badge>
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
        {!editable &&
          grade.status !== "withdrawn" &&
          (can("grading.manage") || can("grading.write")) && (
            <p className="panel-description">
              {t(can("grading.manage") ? "manageGradesOnly" : "gradeAuthorOnly")}
            </p>
          )}
        {actions.isError && <ErrorState error={actions.error} />}
        <PublishedGradeSource grade={grade} />
        {grade.comment && (
          <DetailSection title={t("comment")}>
            <TextContent>{grade.comment}</TextContent>
          </DetailSection>
        )}

        <DetailList
          layout="rows"
          items={[
            {
              key: "period",
              kind: "week" as const,
              label: t("period"),
              value: <GradePeriodText grade={grade} />,
            },
            ...(identity.teacher
              ? [
                  {
                    key: "teacher",
                    kind: "person" as const,
                    label: t("teacher"),
                    value: identity.teacher,
                  },
                ]
              : []),
            {
              key: "created",
              kind: "date" as const,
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
              <NavigationLink
                href={`/app/grading?area=assessments&assessment=${encodeURIComponent(grade.assessment_id)}`}
              >
                {t("assessmentLink")}
              </NavigationLink>
            )}
            {!!timetable && can("timetable.read") && (
              <NavigationLink href={`/app/timetable?${schedule}`}>
                {t("daySchedule")}
              </NavigationLink>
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
            <NavigationButton size="default" onClick={() => setTools("drafts")}>
              {t("academic.open")}
            </NavigationButton>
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
            <ItemTitle>{t("history")}</ItemTitle>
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
            <LoadMore {...history.continuation} />
          </>
        )}
      </Panel>
    </Stack>
  );
}
