import type { AssignmentRequestDecision, AssignmentRequestRead } from "@bod/api-client";

import {
  addDays,
  Button,
  CommandForm,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  personIdFor,
  RecordRow,
  shortId,
  Textarea,
  useAuthUser,
  usePermissions,
  useReferenceNames,
  useTranslation,
  ValueText,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { BookUser } from "lucide-react";
import { useState } from "react";

import { useAssignmentChoices, useAssignmentRequestActions, useAssignmentRequests } from "../api";
import { AssignmentRequestForm } from "../components/AssignmentRequestForm";

type Decision = { row: AssignmentRequestRead; action: AssignmentRequestDecision["decision"] };
const actionKeys = {
  approve: "assignmentRequests.approve",
  reject: "assignmentRequests.reject",
  withdraw: "assignmentRequests.withdraw",
} as const;
export function AssignmentRequestsButton() {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  const teacher = schoolRole(useAuthUser()) === "teacher";
  if ((!teacher || !can("timetable.assignment.request")) && !can("timetable.assignment.review"))
    return null;
  return (
    <>
      <NavigationButton
        aria-label={t("assignmentRequests.title")}
        size="default"
        onClick={() => setOpen(true)}
      >
        <BookUser size={18} />
        {t("assignmentRequests.title")}
      </NavigationButton>
      {open && <AssignmentRequests onClose={() => setOpen(false)} />}
    </>
  );
}
export function AssignmentRequests({ onClose }: { onClose?: () => void }) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const user = useAuthUser();
  const canRequest = can("timetable.assignment.request") && schoolRole(user) === "teacher";
  const choices = useAssignmentChoices(canRequest);
  const query = useAssignmentRequests();
  const names = useReferenceNames(["teaching_groups", "subjects", "school_years", "users"]);
  const [create, setCreate] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const known = new Map<string, string>();
  for (const row of choices.data ?? []) {
    known.set(row.source_group_id, row.source_group_name);
    known.set(row.subject_id, row.subject_name);
    known.set(row.target_school_year_id, row.target_school_year_name);
  }
  const label = (resource: string, id: string) =>
    names[resource]?.[id] ?? known.get(id) ?? t("assignmentRequests.unknown", { id: shortId(id) });
  if (create && canRequest)
    return <AssignmentRequestForm choices={choices} onClose={() => setCreate(false)} />;
  if (decision) return <DecideRequest value={decision} onClose={() => setDecision(null)} />;
  const content = (
    <div className="ui-stack">
      {canRequest && (
        <div className="page-actions">
          <Button onClick={() => setCreate(true)}>{t("assignmentRequests.create")}</Button>
        </div>
      )}
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !query.data?.length ? (
        <EmptyState title={t("assignmentRequests.empty")} />
      ) : (
        <ul className="ui-plain-list">
          {query.data.map((row) => (
            <RecordRow
              key={row.id}
              title={label("subjects", row.subject_id)}
              actions={
                row.status === "proposed" && (
                  <div className="page-actions">
                    {can("timetable.assignment.review") && (
                      <>
                        <Button onClick={() => setDecision({ row, action: "approve" })}>
                          {t("assignmentRequests.approve")}
                        </Button>
                        <Button
                          variant="secondary"
                          tone="danger"
                          onClick={() => setDecision({ row, action: "reject" })}
                        >
                          {t("assignmentRequests.reject")}
                        </Button>
                      </>
                    )}
                    {can("timetable.assignment.request") &&
                      row.teacher_id === personIdFor(user) && (
                        <Button
                          variant="secondary"
                          tone="danger"
                          onClick={() => setDecision({ row, action: "withdraw" })}
                        >
                          {t("assignmentRequests.withdraw")}
                        </Button>
                      )}
                  </div>
                )
              }
            >
              {row.teacher_id !== personIdFor(user) && <p>{label("users", row.teacher_id)}</p>}
              <p>
                {label("teaching_groups", row.source_group_id)}
                {" → "}
                {label("school_years", row.target_school_year_id)}
              </p>
              <p>
                <DateText value={row.valid_from} />
                {" – "}
                <DateText value={addDays(row.valid_to, -1)} />
              </p>
              <ValueText
                tone={
                  row.status === "approved"
                    ? "success"
                    : row.status === "rejected"
                      ? "danger"
                      : undefined
                }
              >
                {t(`assignmentRequests.${row.status}`)}
              </ValueText>
              {row.note && <p className="ui-text-content">{row.note}</p>}
              {row.decision_note && (
                <p className="ui-text-content">
                  {t("assignmentRequests.decisionNote")}: {row.decision_note}
                </p>
              )}
              {row.decided_at && (
                <p>
                  <DateText value={row.decided_at} includeTime />
                  {row.decided_by && <> {label("users", row.decided_by)}</>}
                </p>
              )}
            </RecordRow>
          ))}
        </ul>
      )}
      <Pagination
        offset={query.offset}
        count={query.data?.length ?? 0}
        pending={query.isFetching}
        onChange={query.setOffset}
      />
    </div>
  );
  const heading = {
    title: t("assignmentRequests.title"),
    description: t("assignmentRequests.hint"),
  };
  return onClose ? (
    <Dialog open size="wide" {...heading} onClose={onClose} showCancel>
      {content}
    </Dialog>
  ) : (
    <Panel className="ui-stack">
      <PanelHeader {...heading} />
      {content}
    </Panel>
  );
}
function DecideRequest({ value, onClose }: { value: Decision; onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const command = useAssignmentRequestActions();
  const [note, setNote] = useState("");
  return (
    <CommandForm
      presentation="dialog"
      title={t(actionKeys[value.action])}
      values={note}
      onClose={onClose}
      submitLabel={t(actionKeys[value.action])}
      submitTone={value.action === "approve" ? undefined : "danger"}
      onSubmit={() => command.decide(value.row, value.action, note)}
    >
      <p>{t("assignmentRequests.hint")}</p>
      <Textarea
        label={t("assignmentRequests.decisionNote")}
        maxLength={10000}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
    </CommandForm>
  );
}
