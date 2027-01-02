import type { AssignmentRequestDecision, AssignmentRequestRead } from "@bod/api-client";

import { zAssignmentRequestDecision } from "@bod/api-client/zod.gen";
import {
  addDays,
  Badge,
  Button,
  CommandForm,
  CreateButton,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  personIdFor,
  RecordRow,
  Stack,
  SupportingText,
  Textarea,
  today,
  useAuthUser,
  usePermissions,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { BookUser, RefreshCw } from "lucide-react";
import { type ReactNode, useState } from "react";

import { useTeachingResources } from "../../../substitution/hooks/useTeachingResources";
import { useAssignmentChoices, useAssignmentRequestActions, useAssignmentRequests } from "../api";
import { AssignmentRequestForm } from "../components/AssignmentRequestForm";

type Decision = { row: AssignmentRequestRead; action: AssignmentRequestDecision["decision"] };
const actionKeys = {
  approve: "assignmentRequests.approve",
  reject: "assignmentRequests.reject",
  withdraw: "assignmentRequests.withdraw",
} as const;

// pro vstup do zadosti o vyuku, zachovej navrat do planu.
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

// pro zadosti k vyuce v planu, odlis je od suplovani.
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
  const { years, resources } = useTeachingResources(today(), {
    enabled: can("timetable.edit") && can("timetable.assignment.review") && !!query.data?.length,
  });
  const known = new Map<string, string>();
  if (can("timetable.edit") && can("timetable.assignment.review")) {
    for (const row of years.data ?? []) known.set(row.id, row.name);
    for (const row of resources.data?.teachers ?? []) known.set(row.id, row.name);
    for (const row of resources.data?.groups ?? []) known.set(row.id, row.name);
    for (const row of resources.data?.subjects ?? []) known.set(row.id, row.name);
  }
  for (const row of canRequest ? (choices.data ?? []) : []) {
    known.set(row.source_group_id, row.source_group_name);
    known.set(row.subject_id, row.subject_name);
    known.set(row.target_school_year_id, row.target_school_year_name);
  }
  const self = personIdFor(user);
  const knownLabel = (resource: string, id: string) => {
    if (resource === "users" && id === self && user?.display_name) return user.display_name;
    return names[resource]?.[id] ?? known.get(id);
  };
  const label = (resource: string, id: string) =>
    knownLabel(resource, id) ?? t("assignmentRequests.unknown");
  const summary = (row: AssignmentRequestRead) => (
    <>
      <p>{label("users", row.teacher_id)}</p>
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
      {row.note && <p className="ui-text-content">{row.note}</p>}
    </>
  );
  const actions = (
    <>
      <NavigationButton
        aria-label={t("assignmentRequests.refresh")}
        title={t("assignmentRequests.refresh")}
        disabled={query.isFetching}
        onClick={() => void query.refetch()}
      >
        <RefreshCw size={18} aria-hidden="true" />
      </NavigationButton>
      {canRequest && (
        <CreateButton onClick={() => setCreate(true)}>
          {t("assignmentRequests.create")}
        </CreateButton>
      )}
    </>
  );
  const content = (
    <Stack>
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
              badge={
                <Badge
                  kind="status"
                  tone={
                    row.status === "approved"
                      ? "success"
                      : row.status === "rejected"
                        ? "danger"
                        : undefined
                  }
                >
                  {t(`assignmentRequests.${row.status}`)}
                </Badge>
              }
              actions={
                row.status === "proposed" && (
                  <>
                    {can("timetable.assignment.review") && (
                      <>
                        <Button
                          variant="secondary"
                          onClick={() => setDecision({ row, action: "approve" })}
                        >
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
                  </>
                )
              }
            >
              {summary(row)}

              {row.decision_note && (
                <p className="ui-text-content">
                  {t("assignmentRequests.decisionNote")}: {row.decision_note}
                </p>
              )}
              {row.decided_at && (
                <p>
                  <DateText value={row.decided_at} includeTime />
                  {row.decided_by && knownLabel("users", row.decided_by) && (
                    <> {knownLabel("users", row.decided_by)}</>
                  )}
                </p>
              )}
            </RecordRow>
          ))}
        </ul>
      )}
      <LoadMore {...query.continuation} />
      {create && canRequest && (
        <AssignmentRequestForm choices={choices} onClose={() => setCreate(false)} />
      )}
      {decision && (
        <DecideRequest value={decision} onClose={() => setDecision(null)}>
          <strong>{label("subjects", decision.row.subject_id)}</strong>
          {summary(decision.row)}
        </DecideRequest>
      )}
    </Stack>
  );
  const heading = {
    title: t("assignmentRequests.title"),
    description: t("assignmentRequests.hint"),
  };
  return onClose ? (
    <Dialog open size="wide" {...heading} onClose={onClose} showCancel>
      <Stack>
        <div className="page-actions">{actions}</div>
        {content}
      </Stack>
    </Dialog>
  ) : (
    <Panel stack>
      <PanelHeader variant="page" {...heading} />
      <PanelToolbar>{actions}</PanelToolbar>
      {content}
    </Panel>
  );
}

function DecideRequest({
  value,
  onClose,
  children,
}: {
  children: ReactNode;
  value: Decision;
  onClose: () => void;
}) {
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
      {children}
      <SupportingText>{t("assignmentRequests.hint")}</SupportingText>
      <Textarea
        label={t("assignmentRequests.decisionNote")}
        maxLength={zAssignmentRequestDecision.shape.note.unwrap().unwrap().maxLength ?? undefined}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
    </CommandForm>
  );
}
