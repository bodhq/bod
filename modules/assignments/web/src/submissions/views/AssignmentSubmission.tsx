import type { SubmissionRead } from "@bod/api-client";

import { zFeedback } from "@bod/api-client/zod.gen";
import {
  AsyncList,
  Badge,
  Button,
  ChoiceGroup,
  CommandForm,
  ContentColumns,
  DateText,
  DetailSection,
  EmptyState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  personIdFor,
  queryContent,
  RecordAttachments,
  RecordRow,
  Stack,
  Textarea,
  TextContent,
  toast,
  useAuthUser,
  useFormNavigation,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useAssignmentActions, useSubmissionHistory } from "../../workflow/hooks/useAssignments";
import { SubmissionAttempts } from "../components/SubmissionAttempts";

export function SubmissionDetail({
  submission,
  assignmentTitle,
  groupId,
  subjectId,
  studentName,
  next,
  remaining,
  editable,
  canReturn = false,
  onClose,
}: {
  submission: SubmissionRead;
  assignmentTitle: string;
  groupId: string;
  subjectId: string;
  studentName?: string;
  next?: () => void;
  remaining?: number;
  editable: boolean;
  canReturn?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const user = useAuthUser();
  const [showHistory, setShowHistory] = useState(false);
  const history = useSubmissionHistory(submission.id, submission.student_id, showHistory);
  const navigate = useFormNavigation();
  const [editing, edit] = useState(
    editable &&
      !submission.feedback &&
      !submission.legacy_attachment_ids?.length &&
      submission.workflow_status === "submitted",
  );
  const [grading, setGrading] = useState(false);
  const locked = grading;
  const returnable =
    canReturn &&
    (submission.workflow_status === "submitted" || submission.workflow_status === "reviewed");
  return (
    <Stack>
      <Panel>
        <PanelHeader
          title={studentName || t("board.studentWork")}
          actions={
            <>
              <NavigationButton size="default" disabled={grading} onClick={() => navigate(onClose)}>
                {t("back")}
              </NavigationButton>
              {next && (
                <Button variant="secondary" disabled={grading} onClick={() => navigate(next)}>
                  {t("board.next")}
                </Button>
              )}
            </>
          }
        />
        <div className="assignment-facts">
          {submission.workflow_status !== "submitted" || !remaining ? (
            <Badge kind="status">
              {t(`workflow.state.${submission.workflow_status ?? "submitted"}`)}
            </Badge>
          ) : null}
          {remaining != null && remaining > 0 && (
            <span>{t("board.remaining", { count: remaining })}</span>
          )}
        </div>
      </Panel>
      <ContentColumns layout="paired">
        <SubmissionAttempts
          key={submission.id}
          assignmentId={submission.assignment_id}
          assignmentTitle={assignmentTitle}
          legacyText={submission.text}
          submissionId={submission.id}
          studentId={submission.student_id}
          groupId={groupId}
          subjectId={subjectId}
          editable={editable}
          locked={locked}
          onEditingChange={setGrading}
        />
        <Stack>
          {editable && editing ? (
            <Panel stack>
              <PanelHeader title={t("board.feedbackFor", { number: submission.attempt })} />
              <FeedbackForm
                key={JSON.stringify([
                  submission.id,
                  submission.student_id,
                  submission.attempt,
                  returnable,
                ])}
                submission={submission}
                returnable={returnable}
                onClose={() => edit(false)}
              />
            </Panel>
          ) : (
            <Panel stack>
              <PanelHeader title={t("board.feedbackFor", { number: submission.attempt })} />
              {submission.feedback && (
                <DetailSection title={t("attempts.latestFeedback")}>
                  <div className="assignment-reading">
                    <TextContent>{submission.feedback}</TextContent>
                  </div>
                </DetailSection>
              )}
              {!submission.feedback && !editable && <p>{t("board.state.submitted")}</p>}
              {!!submission.legacy_attachment_ids?.length && (
                <RecordAttachments
                  sourceType="assignment_submissions"
                  sourceId={submission.id}
                  sourceLabel={assignmentTitle}
                  editable={submission.student_id === personIdFor(user)}
                />
              )}
              <div className="page-actions">
                {!showHistory && (
                  <NavigationButton size="default" onClick={() => setShowHistory(true)}>
                    {t("history")}
                  </NavigationButton>
                )}
                {editable && (
                  <Button disabled={grading} onClick={() => edit(true)}>
                    {t("board.sendFeedback")}
                  </Button>
                )}
              </div>
            </Panel>
          )}
          {showHistory && (
            <Panel>
              <PanelHeader
                title={t("history")}
                actions={
                  <NavigationButton size="default" onClick={() => setShowHistory(false)}>
                    {t("attempts.hideHistory")}
                  </NavigationButton>
                }
              />
              <AsyncList
                state={queryContent(history)}
                onRetry={() => history.refetch()}
                label={t("history")}
                empty={<EmptyState title={t("empty")} />}
                getKey={(row) => row.id}
                className="ui-plain-list"
              >
                {(item) =>
                  item.status === "loading" ? (
                    <RecordRow pending />
                  ) : (
                    <RecordRow
                      title={t("attempt", { number: Number(item.data.data.attempt ?? 1) })}
                    >
                      <DateText value={item.data.created_at} includeTime />
                      <div className="assignment-reading">
                        <TextContent>{String(item.data.data.text ?? "")}</TextContent>
                      </div>
                      {item.data.data.feedback != null && (
                        <div className="assignment-reading">
                          <TextContent>{String(item.data.data.feedback)}</TextContent>
                        </div>
                      )}
                    </RecordRow>
                  )
                }
              </AsyncList>
              <LoadMore {...history.continuation} />
            </Panel>
          )}
        </Stack>
      </ContentColumns>
    </Stack>
  );
}

function FeedbackForm({
  submission,
  returnable,
  onClose,
}: {
  submission: SubmissionRead;
  returnable: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useAssignmentActions();
  const [feedback, setFeedback] = useState(submission.feedback ?? "");
  const [returning, setReturning] = useState(false);
  const [expectedRevision] = useState(submission.revision);
  return (
    <CommandForm
      presentation="inline"
      feedback={false}
      recoverable
      title={t("board.feedbackFor", { number: submission.attempt })}
      values={{ feedback, returning }}
      submitLabel={t(returning ? "workflow.return" : "board.sendFeedback")}
      submitTone={returning ? "warning" : undefined}
      onSaved={() => {
        toast.success(t(returning ? "board.sentBack" : "board.reviewed"));
        onClose();
      }}
      onClose={onClose}
      disabled={!feedback.trim() || !zFeedback.shape.feedback.safeParse(feedback).success}
      onSubmit={() =>
        (returning ? actions.returnWork : actions.feedback)(submission.id, {
          feedback,
          expected_revision: expectedRevision,
        })
      }
    >
      {returnable && (
        <ChoiceGroup
          stretch={false}
          label={t("feedback")}
          value={returning ? "return" : "review"}
          options={[
            { value: "review", label: t("board.finishReview") },
            { value: "return", label: t("workflow.return") },
          ]}
          onChange={(value) => setReturning(value === "return")}
        />
      )}
      {returning && <p>{t("workflow.returnHint")}</p>}
      <Textarea
        rows={4}
        label={t("board.visibleComment")}
        placeholder={t(returning ? "board.revision" : "board.comment")}
        value={feedback}
        onChange={(event) => setFeedback(event.target.value)}
        required
        maxLength={zFeedback.shape.feedback.maxLength ?? undefined}
      />
    </CommandForm>
  );
}
