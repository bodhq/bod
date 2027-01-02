import type { AssignmentRead } from "@bod/api-client";

import {
  AsyncList,
  Badge,
  Button,
  ContentColumns,
  DateText,
  DetailSection,
  EmptyState,
  ErrorState,
  FormNavigation,
  LoadMore,
  Panel,
  PanelHeader,
  queryContent,
  RecordAttachments,
  RecordRow,
  RecordShareButton,
  Stack,
  TextContent,
  useActionFeedback,
  useAuthUser,
  useFormNavigation,
  usePermissions,
  useQueryValue,
  useReferenceNames,
  useTranslation,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { ClipboardCheck, FileText, History, Users } from "lucide-react";
import { useLayoutEffect, useState } from "react";

import { AssignmentConnections } from "../../connections/components/AssignmentConnections";
import { ClosedDraft, StudentWork } from "../../submissions/components/StudentWork";
import { SubmissionRoute } from "../../submissions/components/SubmissionRoute";
import { AssignmentDialog } from "../../workspace/views/AssignmentDialog";
import { AssignmentEditor, AssignmentStateForm } from "../components/AssignmentEditor";
import { AssignmentProgressView } from "../components/AssignmentProgress";
import { AssignmentVersions } from "../components/AssignmentVersions";
import { WorkGroups } from "../components/WorkGroups";
import { useAssignmentActions, useSubmissions } from "../hooks/useAssignments";
import { useReviewQueue } from "../hooks/useReviewQueue";

export function AssignmentDetail({ assignment }: { assignment: AssignmentRead }) {
  const notify = useActionFeedback();
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const user = useAuthUser();
  const names = useReferenceNames(["users", "subjects", "teaching_groups"]);
  const actions = useAssignmentActions();
  const own = assignment.own_submissions?.[0];
  const [submit, setSubmit] = useState(
    () => !own || assignment.own_workflow_state === "draft" || own.workflow_status === "returned",
  );
  const navigate = useFormNavigation();
  const [selected, setSelected] = useQueryValue("submission");
  const [tab, setTab] = useQueryValue("assignmentTab", "instructions");
  const [editing, setEditing] = useState<"edit" | "withdraw" | "archive" | null>(null);
  const editable =
    can("assignments.manage") || (can("assignments.write") && assignment.created_by === user?.id);
  const late = Date.now() > Date.parse(assignment.due_at);
  const eligible = can("assignments.submit") && assignment.can_submit === true;
  const versionNumber = assignment.current_version_number;
  const tabs = [
    { id: "instructions", title: t("instructions"), icon: FileText },
    ...(editable && assignment.status !== "draft"
      ? [
          { id: "progress", title: t("workflow.progress"), icon: ClipboardCheck },
          { id: "groups", title: t("workflow.groups"), icon: Users },
        ]
      : []),
    ...(typeof versionNumber === "number" && (editable ? versionNumber > 0 : versionNumber > 1)
      ? [{ id: "versions", title: t("workflow.versions"), icon: History }]
      : []),
  ];
  const active = tabs.some((item) => item.id === tab) ? tab : "instructions";
  const instructions = active === "instructions";
  const reviewing = editable && active === "progress";
  const queue = useReviewQueue(assignment.id, reviewing, selected);
  const visibleWork =
    !editable &&
    instructions &&
    !editing &&
    assignment.status !== "draft" &&
    can("assignments.read");
  const submissions = useSubmissions(assignment.id, visibleWork);
  const openSubmission = (id: string) => setSelected(id, { attempt: "" });
  const student = !!assignment.own_workflow_state;
  const group =
    assignment.group_name ?? names.teaching_groups?.[assignment.group_id] ?? t("unknownGroup");
  const subject =
    assignment.subject_name ?? names.subjects?.[assignment.subject_id] ?? t("unknownSubject");
  const editor =
    editing &&
    editable &&
    (editing === "edit" ? (
      <AssignmentEditor assignment={assignment} onClose={() => setEditing(null)} />
    ) : (
      <AssignmentStateForm
        assignment={assignment}
        decision={editing}
        onClose={() => setEditing(null)}
      />
    ));
  const closeSubmission = () => setSelected("", { attempt: "" });
  // I při přímém odkazu se musí nejdřív otevřít nadřazený dialog zadání.
  const [ready, setReady] = useState(!selected);
  useLayoutEffect(() => setReady(true), []);
  const solving = instructions && eligible && submit;
  const closedDraft =
    instructions &&
    assignment.own_workflow_state === "draft" &&
    assignment.can_submit === false &&
    can("assignments.submit");
  return (
    <Stack>
      {editor}
      {ready && selected && (
        <FormNavigation>
          <AssignmentDialog
            title={assignment.title}
            contentKey={selected}
            onClose={closeSubmission}
          >
            <SubmissionRoute
              assignment={assignment}
              submissionId={selected}
              names={names.users ?? {}}
              editable={editable}
              review={
                reviewing
                  ? {
                      next: queue.next
                        ? () => {
                            if (queue.next) openSubmission(queue.next);
                          }
                        : undefined,
                      count: queue.pending,
                      recipient: queue.current,
                    }
                  : undefined
              }
              canReturn={editable && assignment.status === "published"}
              onClose={closeSubmission}
            />
          </AssignmentDialog>
        </FormNavigation>
      )}
      <ContentColumns layout="paired">
        <Stack>
          <Panel stack>
            <ValueGroup>
              {subject && <ValueText kind="subject">{subject}</ValueText>}
              {group && <ValueText kind="group">{group}</ValueText>}
              {!editable && assignment.author_name && (
                <ValueText kind="person">{assignment.author_name}</ValueText>
              )}
            </ValueGroup>
            {tabs.length > 1 && (
              <ViewSwitcher
                label={assignment.title}
                items={tabs}
                value={active}
                onChange={(value) => {
                  if (value !== active) navigate(() => setTab(value));
                }}
              />
            )}
            {instructions && (
              <>
                <div className="assignment-facts">
                  <strong>
                    {t("due")} <DateText value={assignment.due_at} includeTime />
                  </strong>
                  {student && assignment.own_workflow_state ? (
                    <Badge kind="status">{t(`board.state.${assignment.own_workflow_state}`)}</Badge>
                  ) : (
                    <Badge kind="status">{t(assignment.status)}</Badge>
                  )}
                </div>
                <div className="assignment-reading">
                  <TextContent>{assignment.instructions}</TextContent>
                </div>
                {own?.feedback && (
                  <DetailSection
                    title={t(
                      own.workflow_status === "returned"
                        ? "board.returnedFeedback"
                        : "attempts.latestFeedback",
                    )}
                  >
                    <div className="assignment-reading">
                      <TextContent>{own.feedback}</TextContent>
                    </div>
                  </DetailSection>
                )}
                {student && late && !assignment.allow_late && <p>{t("pastDue")}</p>}
                {student && late && eligible && <p>{t("board.lateAllowed")}</p>}
                <RecordAttachments
                  sourceType="school_assignments"
                  sourceId={assignment.id}
                  editable={editable}
                  sourceLabel={assignment.title}
                />
                {actions.isError && <ErrorState error={actions.error} />}
                <div className="page-actions">
                  <RecordShareButton
                    sourceType="school_assignments"
                    sourceId={assignment.id}
                    title={assignment.title}
                    status={assignment.status}
                    isOwner={assignment.created_by === user?.id}
                  />
                  {editable &&
                    (assignment.status === "draft" || assignment.status === "published") && (
                      <Button variant="secondary" onClick={() => setEditing("edit")}>
                        {t("workflow.edit")}
                      </Button>
                    )}
                  {editable && assignment.status === "published" && (
                    <Button
                      variant="secondary"
                      tone="danger"
                      onClick={() => setEditing("withdraw")}
                    >
                      {t("workflow.withdraw")}
                    </Button>
                  )}
                  {editable &&
                    (assignment.status === "published" || assignment.status === "withdrawn") && (
                      <Button variant="secondary" onClick={() => setEditing("archive")}>
                        {t("workflow.archive")}
                      </Button>
                    )}
                  {editable && assignment.status === "draft" && (
                    <Button
                      isLoading={actions.isPending}
                      onClick={() =>
                        actions
                          .publish(assignment.id, { expected_revision: assignment.revision })
                          .then(() => notify("published"))
                          .catch(() => {})
                      }
                    >
                      {t("publish")}
                    </Button>
                  )}
                  {eligible && !submit && (
                    <Button onClick={() => setSubmit(true)}>
                      {t(own ? "board.more" : "board.workSaved")}
                    </Button>
                  )}
                </div>
              </>
            )}
          </Panel>
          {instructions && <AssignmentConnections assignment={assignment} editable={editable} />}
        </Stack>
        {solving ? (
          <StudentWork
            previous={student && own?.workflow_status === "returned" ? own.text : undefined}
            assignmentId={assignment.id}
            onClose={() => {
              setSubmit(false);
            }}
          />
        ) : closedDraft ? (
          <ClosedDraft assignmentId={assignment.id} />
        ) : null}
      </ContentColumns>
      {reviewing && <AssignmentProgressView queue={queue} onOpen={openSubmission} />}
      {active === "groups" && (
        <WorkGroups id={assignment.id} canCreate={assignment.status === "published"} />
      )}
      {active === "versions" && typeof versionNumber === "number" && (
        <AssignmentVersions id={assignment.id} current={versionNumber} />
      )}
      {visibleWork && (submissions.isError || !!submissions.data?.length) && (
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
                    (student ? undefined : names.users?.[item.data.student_id]) ??
                    t("attempt", { number: item.data.attempt })
                  }
                  open={{
                    label: t("open"),
                    onClick: () => openSubmission(item.data.id),
                  }}
                >
                  <DateText value={item.data.submitted_at} includeTime />
                  {item.data.late && <p>{t("late")}</p>}
                  {!student && (
                    <div className="assignment-reading">
                      <TextContent>{item.data.text}</TextContent>
                    </div>
                  )}
                  {!student && item.data.feedback && (
                    <DetailSection title={t("feedback")}>
                      <div className="assignment-reading">
                        <TextContent>{item.data.feedback}</TextContent>
                      </div>
                    </DetailSection>
                  )}
                </RecordRow>
              )
            }
          </AsyncList>
          <LoadMore {...submissions.continuation} />
        </Panel>
      )}
    </Stack>
  );
}
