import type { SubmissionRead } from "@bod/api-client";

import {
  AsyncList,
  AttachmentButton,
  Button,
  CommandForm,
  DateText,
  DetailList,
  DetailSection,
  EmptyState,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  Textarea,
  TextContent,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useAssignmentActions, useSubmissionHistory } from "../api";
export function SubmissionForm({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation("assignments");
  const actions = useAssignmentActions();
  const [text, setText] = useState("");
  return (
    <CommandForm
      title={t("text")}
      values={text}
      onClose={onClose}
      submitLabel={t("submit")}
      disabled={!text.trim()}
      onSubmit={() => actions.submit(id, { text })}
    >
      <Textarea
        label={t("text")}
        value={text}
        onChange={(event) => setText(event.target.value)}
        required
        maxLength={50000}
        rows={8}
      />
    </CommandForm>
  );
}
export function SubmissionDetail({
  submission,
  assignmentTitle,
  studentName,
  editable,
  onClose,
}: {
  submission: SubmissionRead;
  assignmentTitle: string;
  studentName?: string;
  editable: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const user = useAuthUser();
  const history = useSubmissionHistory(submission.id);
  const [feedback, setFeedback] = useState(editable);
  return (
    <div className="ui-stack">
      <Panel>
        <PanelHeader
          title={t("attempt", { number: submission.attempt })}
          description={assignmentTitle}
          actions={
            <Button variant="secondary" onClick={onClose}>
              {t("back")}
            </Button>
          }
        />
        <DetailList
          items={[
            ...(studentName ? [{ key: "student", label: t("student"), value: studentName }] : []),
            {
              key: "date",
              label: t("submittedAt"),
              value: <DateText value={submission.submitted_at} includeTime />,
            },
            { key: "timing", label: t("status"), value: t(submission.late ? "late" : "onTime") },
          ]}
        />
        <DetailSection title={t("text")}>
          <TextContent>{submission.text}</TextContent>
        </DetailSection>
        {submission.feedback && (
          <DetailSection title={t("feedback")}>
            <TextContent>{submission.feedback}</TextContent>
          </DetailSection>
        )}
        <div className="page-actions">
          <AttachmentButton
            sourceType="assignment_submissions"
            sourceId={submission.id}
            editable={submission.student_id === user?.id}
          />
          {editable && !feedback && (
            <Button onClick={() => setFeedback(true)}>{t("feedback")}</Button>
          )}
        </div>
      </Panel>
      {feedback && <FeedbackForm submission={submission} onClose={() => setFeedback(false)} />}
      <Panel>
        <PanelHeader title={t("history")} />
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
              <RecordRow title={t("attempt", { number: Number(item.data.data.attempt ?? 1) })}>
                <DateText value={item.data.created_at} includeTime />
                <TextContent>{String(item.data.data.text ?? "")}</TextContent>
                {item.data.data.feedback != null && (
                  <TextContent>{String(item.data.data.feedback)}</TextContent>
                )}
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
      </Panel>
    </div>
  );
}
function FeedbackForm({
  submission,
  onClose,
}: {
  submission: SubmissionRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useAssignmentActions();
  const [feedback, setFeedback] = useState(submission.feedback ?? "");
  return (
    <CommandForm
      title={t("feedback")}
      values={feedback}
      onClose={onClose}
      disabled={!feedback.trim()}
      onSubmit={() =>
        actions.feedback(submission.id, { feedback, expected_revision: submission.revision })
      }
    >
      <Textarea
        label={t("feedback")}
        value={feedback}
        onChange={(event) => setFeedback(event.target.value)}
        required
        maxLength={20000}
      />
    </CommandForm>
  );
}
