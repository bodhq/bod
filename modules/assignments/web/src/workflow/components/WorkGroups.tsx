import { zWorkGroupCreate } from "@bod/api-client/zod.gen";
import {
  Badge,
  Button,
  CommandForm,
  DetailSection,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  ProgressMeter,
  RecordRow,
  requireValue,
  SelectionPicker,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { assignmentWorkflowQueries } from "../api";
import { useAssignmentActions } from "../hooks/useAssignments";

const members = zWorkGroupCreate.shape.student_ids.toJSONSchema();
const minMembers = requireValue(members.minItems);
const maxMembers = requireValue(members.maxItems);
const defaultDraw = Math.min(maxMembers, Math.max(minMembers, 4));

export function WorkGroups({ id, canCreate }: { id: string; canCreate: boolean }) {
  const { t } = useTranslation("assignments");
  const groups = useQuery(assignmentWorkflowQueries.groups(id));
  const recipients = useQuery(assignmentWorkflowQueries.recipients(id));
  const actions = useAssignmentActions();
  const [creating, setCreating] = useState(false);
  const [drawSize, setDrawSize] = useState(String(defaultDraw));
  const [name, setName] = useState("");
  const [selected, select] = useState<string[]>([]);
  const close = () => {
    setCreating(false);
    setName("");
    select([]);
  };
  if (groups.isPending || recipients.isPending)
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  if (groups.error || recipients.error)
    return (
      <Panel>
        <ErrorState
          error={groups.error ?? recipients.error}
          onRetry={() => Promise.all([groups.refetch(), recipients.refetch()])}
        />
      </Panel>
    );
  if (!groups.data || !recipients.data)
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  const names = new Map(
    recipients.data.map((row) => [
      row.student_id,
      row.student_name ?? t("workflow.unknownStudent"),
    ]),
  );
  const assigned = new Set(groups.data.flatMap((group) => group.student_ids));
  const candidates = recipients.data.filter((row) => !assigned.has(row.student_id));
  const submissions = new Set(
    recipients.data.filter((row) => row.submission_id).map((row) => row.student_id),
  );
  const states = new Map(recipients.data.map((row) => [row.student_id, row.state]));
  const total = recipients.data.length;
  const summary = t("workflow.allocated", { count: total - candidates.length, total });
  const eligible = new Set(candidates.map((row) => row.student_id));
  const stale = selected.some((id) => !eligible.has(id));
  const remaining = candidates.length - selected.length;
  const size = Number(drawSize);
  const maxSize = Math.min(eligible.size, maxMembers);
  const createDialog = creating && (
    <CommandForm
      recoverable
      title={t("workflow.addGroup")}
      values={{ name, selected }}
      onClose={close}
      disabled={
        stale || !name.trim() || selected.length < minMembers || selected.length > maxMembers
      }
      onSubmit={() => actions.createWorkGroup(id, { name: name.trim(), student_ids: selected })}
    >
      <p>{t("workflow.groupsHint", { min: minMembers, max: maxMembers })}</p>
      <div className="assignment-group-form">
        <Input
          required
          maxLength={zWorkGroupCreate.shape.name.maxLength ?? undefined}
          label={t("name")}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Input
          type="number"
          label={t("workflow.size")}
          value={drawSize}
          error={
            size > maxSize || size < minMembers || !Number.isInteger(size)
              ? t("workflow.drawLimit", { min: minMembers, max: maxSize })
              : undefined
          }
          onChange={(event) => setDrawSize(event.target.value)}
        />
        <Button
          variant="secondary"
          disabled={
            stale ||
            !Number.isInteger(size) ||
            size > maxSize ||
            size < minMembers ||
            size <= selected.length
          }
          onClick={() => {
            const pool = [...eligible].filter((id) => !selected.includes(id));
            const next = [...selected];
            while (next.length < size && pool.length)
              next.push(...pool.splice(Math.floor(Math.random() * pool.length), 1));
            select(next);
          }}
        >
          {t("workflow.draw")}
        </Button>
      </div>
      {stale && <p role="alert">{t("workflow.rosterChanged")}</p>}
      {remaining === 1 && !stale && <ValueText tone="warning">{t("workflow.oneLeft")}</ValueText>}
      {!candidates.length && !stale ? (
        <EmptyState title={t("workflow.noStudents")} />
      ) : (
        <SelectionPicker
          value={selected}
          onChange={select}
          limit={maxMembers}
          bulk
          selectedLabels={Object.fromEntries(names)}
          label={t("workflow.members")}
          options={candidates.map((row) => ({
            value: row.student_id,
            label: names.get(row.student_id) ?? t("workflow.unknownStudent"),
          }))}
        />
      )}
    </CommandForm>
  );
  return (
    <Panel stack>
      {createDialog}
      <PanelHeader
        title={t("workflow.groups")}
        description={t("workflow.groupsHint", { min: minMembers, max: maxMembers })}
      />
      <PanelToolbar>
        {canCreate && (
          <Button
            disabled={candidates.length < minMembers}
            onClick={() => {
              setDrawSize(String(Math.min(maxSize, defaultDraw)));
              setCreating(true);
            }}
          >
            {t("workflow.addGroup")}
          </Button>
        )}
      </PanelToolbar>
      {total > 0 && (
        <div className="assignment-facts">
          <strong>{summary}</strong>
          <ProgressMeter value={total - candidates.length} max={total} label={summary} />
        </div>
      )}
      {candidates.length === 1 && canCreate && (
        <ValueText tone="warning">{t("workflow.oneLeft")}</ValueText>
      )}
      {!total && <EmptyState title={t("workflow.noStudents")} />}
      {groups.data.length > 0 && (
        <ul className="ui-plain-list">
          {groups.data.map((group) => {
            const submitted = group.student_ids.filter((id) => submissions.has(id)).length;
            return (
              <RecordRow key={group.id} title={group.name}>
                <div className="assignment-facts">
                  {t("workflow.summary", { submitted, expected: group.student_ids.length })}
                </div>
                <ul className="assignment-roster">
                  {group.student_ids.map((id) => {
                    const state = states.get(id);
                    return (
                      <li key={id}>
                        <ValueGroup>
                          <strong>{names.get(id) ?? t("workflow.unknownStudent")}</strong>
                          {state && (
                            <Badge
                              kind="status"
                              tone={
                                state === "reviewed"
                                  ? "success"
                                  : state === "returned"
                                    ? "warning"
                                    : "neutral"
                              }
                            >
                              {t(`workflow.state.${state}`)}
                            </Badge>
                          )}
                        </ValueGroup>
                      </li>
                    );
                  })}
                </ul>
              </RecordRow>
            );
          })}
        </ul>
      )}
      {candidates.length > 0 && (
        <DetailSection title={t("workflow.free", { count: candidates.length })}>
          <ul className="assignment-roster">
            {candidates.map((row) => (
              <li key={row.student_id}>{names.get(row.student_id)}</li>
            ))}
          </ul>
        </DetailSection>
      )}
    </Panel>
  );
}
