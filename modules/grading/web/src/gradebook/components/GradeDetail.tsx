import type { GradeRead } from "@bod/api-client";

import {
  AsyncList,
  Badge,
  Button,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  DisclosureSummary,
  EmptyState,
  ErrorState,
  LoadMore,
  NavigationButton,
  NavigationLink,
  Panel,
  queryContent,
  RecordAttachments,
  RecordRow,
  RecordShareButton,
  Stack,
  TextContent,
  useActionFeedback,
  useAuthUser,
  useExtension,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { CalendarDays, ClipboardList, FolderOpen } from "lucide-react";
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
  withinAssessment = false,
  onClose,
}: {
  grade: GradeRead;
  withinAssessment?: boolean;

  records: GradeRead[];
  identity: { student: string; subject: string; group: string; teacher?: string };
  onClose: () => void;
}) {
  const notify = useActionFeedback();
  const { t } = useTranslation("grading");

  const can = usePermissions();
  const timetable = useExtension("records.lesson-choice");
  const user = useAuthUser();
  const schedule = new URLSearchParams({ den: grade.graded_on, scheduleView: "day" });
  if (schoolRole(user) === "parent") schedule.set("student", grade.student_id);
  const actions = useGradeActions();
  const [, setAssessment] = useQueryValue("assessment");
  const [tools, setTools] = useQueryValue("gradeTools");
  const academic =
    can("grading.write") || can("grading.manage") || can("grading.adjustments.manage");

  const [change, setChange] = useState<"correct" | "withdraw" | null>(null);
  const editable = can("grading.write") && (grade.created_by === user?.id || can("grading.manage"));
  const history = useGradeHistory(grade.id, editable);
  return (
    <Dialog
      open
      showCancel
      size={tools && academic ? "wide" : "standard"}
      title={grade.assessment_title ?? identity.subject}
      description={[
        identity.student,
        identity.group,
        grade.assessment_title ? identity.subject : null,
      ]
        .filter(Boolean)
        .join(", ")}
      onClose={() => (tools && academic ? setTools("") : onClose())}
      busy={actions.isPending}
    >
      {tools && academic ? (
        <AcademicTools
          grade={grade}
          identity={identity}
          area={tools}
          onAreaChange={setTools}
          onClose={() => setTools("")}
        />
      ) : (
        <Stack>
          {change && editable && grade.status !== "withdrawn" && (
            <GradeChangeForm grade={grade} mode={change} onClose={() => setChange(null)} />
          )}
          <Panel stack className="grading-options">
            <div className="grading-toolbar">
              <ValueGroup>
                <ValueText>
                  <strong className="grading-detail-value">{grade.value}</strong>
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
                            .then(() => notify("published"))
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
                  value: (
                    <span>
                      <GradePeriodText grade={grade} />
                    </span>
                  ),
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

            {((grade.assessment_id && !withinAssessment) ||
              (!!timetable && can("timetable.read"))) && (
              <div className="page-actions">
                {grade.assessment_id && !withinAssessment && (
                  <NavigationButton
                    size="default"
                    onClick={() =>
                      setAssessment(grade.assessment_id ?? "", { grade: "", gradeTools: "" })
                    }
                  >
                    <ClipboardList size={18} aria-hidden="true" />
                    {t("assessmentLink")}
                  </NavigationButton>
                )}
                {!!timetable && can("timetable.read") && (
                  <NavigationLink href={`/app/timetable?${schedule}`}>
                    <CalendarDays size={18} aria-hidden="true" />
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
                  <FolderOpen size={18} aria-hidden="true" />
                  {t("academic.open")}
                </NavigationButton>
              )}
              <RecordShareButton
                sourceType="student_grades"
                sourceId={grade.id}
                title={[identity.student, identity.subject, grade.value, t(grade.status)].join(
                  ", ",
                )}
                status={grade.status}
              />
            </div>
            {editable && (
              <details>
                <DisclosureSummary>{t("history")}</DisclosureSummary>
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
              </details>
            )}
          </Panel>
        </Stack>
      )}
    </Dialog>
  );
}
