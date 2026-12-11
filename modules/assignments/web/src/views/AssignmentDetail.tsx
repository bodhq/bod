import type { AssignmentRead, SubmissionRead } from "@bod/api-client";

import {
  AsyncList,
  AttachmentButton,
  Button,
  DateText,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  TextContent,
  useAuthUser,
  usePermissions,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useAssignmentActions, useSubmissions } from "../api";
import { SubmissionDetail, SubmissionForm } from "./AssignmentSubmission";
export function AssignmentDetail({
  assignment,
  onClose,
}: {
  assignment: AssignmentRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const user = useAuthUser();
  const names = useReferenceNames(["users", "subjects", "teaching_groups"]);
  const actions = useAssignmentActions();
  const submissions = useSubmissions(assignment.id);
  const [submit, setSubmit] = useState(true);
  const [selected, setSelected] = useState<SubmissionRead | null>(null);
  const editable =
    can("assignments.write") && (assignment.created_by === user?.id || can("assignments.manage"));
  const mine = submissions.data?.find((row) => row.student_id === user?.id);
  const late = Date.now() > Date.parse(assignment.due_at);
  const eligible =
    can("assignments.submit") &&
    assignment.status === "published" &&
    (!mine || assignment.allow_resubmission) &&
    (!late || assignment.allow_late);
  if (selected)
    return (
      <SubmissionDetail
        submission={submissions.data?.find((row) => row.id === selected.id) ?? selected}
        assignmentTitle={assignment.title}
        studentName={names.users?.[selected.student_id]}
        editable={editable}
        onClose={() => setSelected(null)}
      />
    );
  return (
    <div className="ui-stack">
      <Panel>
        <PanelHeader
          title={assignment.title}
          description={names.subjects?.[assignment.subject_id] ?? t("unknownSubject")}
          actions={
            <Button variant="secondary" onClick={onClose}>
              {t("back")}
            </Button>
          }
        />
        <DetailList
          items={[
            {
              key: "group",
              label: t("group"),
              value: names.teaching_groups?.[assignment.group_id] ?? t("unknownGroup"),
            },
            {
              key: "due",
              label: t("due"),
              value: <DateText value={assignment.due_at} includeTime />,
            },
            { key: "status", label: t("status"), value: t(assignment.status) },
          ]}
        />
        <DetailSection title={t("instructions")}>
          <TextContent>{assignment.instructions}</TextContent>
        </DetailSection>
        {actions.isError && <ErrorState error={actions.error} />}
        <div className="page-actions">
          <AttachmentButton
            sourceType="school_assignments"
            sourceId={assignment.id}
            editable={editable}
          />
          {editable && assignment.status === "draft" && (
            <Button
              isLoading={actions.isPending}
              onClick={() =>
                actions
                  .publish(assignment.id, { expected_revision: assignment.revision })
                  .catch(() => {})
              }
            >
              {t("publish")}
            </Button>
          )}
          {eligible && !submit && <Button onClick={() => setSubmit(true)}>{t("submit")}</Button>}
        </div>
        {late && !assignment.allow_late && <p>{t("pastDue")}</p>}
      </Panel>
      {eligible && submit && <SubmissionForm id={assignment.id} onClose={() => setSubmit(false)} />}
      <Panel>
        <PanelHeader title={t("submissions")} />
        <AsyncList
          state={queryContent(submissions)}
          onRetry={() => submissions.refetch()}
          label={t("submissions")}
          empty={<EmptyState title={t("empty")} />}
          getKey={(row) => row.id}
          className="ui-plain-list"
        >
          {(item) =>
            item.status === "loading" ? (
              <RecordRow pending />
            ) : (
              <RecordRow
                title={
                  names.users?.[item.data.student_id] ?? t("attempt", { number: item.data.attempt })
                }
                actions={
                  <Button variant="secondary" onClick={() => setSelected(item.data)}>
                    {t("open")}
                  </Button>
                }
              >
                <DateText value={item.data.submitted_at} includeTime />
                {item.data.late && <p>{t("late")}</p>}
                <TextContent>{item.data.text}</TextContent>
                {item.data.feedback && (
                  <DetailSection title={t("feedback")}>
                    <TextContent>{item.data.feedback}</TextContent>
                  </DetailSection>
                )}
              </RecordRow>
            )
          }
        </AsyncList>
        <Pagination
          offset={submissions.offset}
          count={submissions.data?.length ?? 0}
          pending={submissions.isFetching}
          onChange={submissions.setOffset}
        />
      </Panel>
    </div>
  );
}
