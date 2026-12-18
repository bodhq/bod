import {
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  RecordRow,
  RowActions,
  Select,
  useConfirm,
  useDiscardChanges,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useState } from "react";

import { useTeachingBlocks } from "../hooks/useTeachingBlocks";

export function CommonTeachingBlocks({
  planId,
  readOnly,
  onPrepare,
}: {
  planId: string;
  readOnly: boolean;
  onPrepare: (step: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const confirm = useConfirm();
  const m = useTeachingBlocks(planId);
  const [search, setSearch] = useState("");
  const close = useDiscardChanges(m.dirty, m.save.isPending, () => m.setEditor(null));
  useUnsavedChanges(m.dirty);
  if (m.loading) return <LoadingState>{t("planner.loading")}</LoadingState>;
  if (m.error) return <ErrorState error={m.error} onRetry={m.retry} />;
  if (!m.week || !m.plan.assignments.length)
    return (
      <EmptyState
        title={t(!m.week ? "planner.beforeTeaching" : "planner.beforeBlocks")}
        action={
          <Button onClick={() => onPrepare(!m.week ? "cycle" : "teaching")}>
            {t(!m.week ? "planner.openCycle" : "planner.step.teaching")}
          </Button>
        }
      />
    );
  return (
    <>
      <Panel className="ui-stack">
        <PanelHeader
          title={t("planner.step.blocks")}
          description={t("blocks.hint")}
          actions={
            !readOnly && (
              <Button
                isLoading={m.open.isPending}
                onClick={() => {
                  setSearch("");
                  m.open.mutate(undefined);
                }}
              >
                {t("planner.newBlock")}
              </Button>
            )
          }
        />
        {m.weeks.length > 1 && (
          <Select
            label={t("planner.blocksWeek")}
            value={String(m.week.id)}
            fieldWidth="standard"
            onValueChange={m.setWeekId}
          >
            {m.weeks.map((week) => (
              <option key={String(week.id)} value={String(week.id)}>
                {String(week.code)}
              </option>
            ))}
          </Select>
        )}
        {m.open.isError && <ErrorState error={m.open.error} />}
        {m.remove.isError && <ErrorState error={m.remove.error} />}
        {!m.blocks.length ? (
          <EmptyState title={t("blocks.empty")} description={t("blocks.optional")} />
        ) : (
          <ul className="ui-plain-list">
            {m.blocks.map((block) => (
              <RecordRow
                key={String(block.id)}
                title={String(block.name)}
                actions={
                  !readOnly && (
                    <RowActions
                      label={String(block.name)}
                      primary={{
                        label: t("blocks.edit"),
                        disabled: m.open.isPending || m.remove.isPending,
                        onClick: () => {
                          setSearch("");
                          m.open.mutate(block);
                        },
                      }}
                      actions={[
                        {
                          label: t("blocks.remove"),
                          tone: "danger",
                          disabled: m.remove.isPending,
                          onClick: () =>
                            confirm({
                              title: t("blocks.remove"),
                              description: t("blocks.removeHint"),
                              confirmLabel: t("blocks.remove"),
                              destructive: true,
                              onConfirm: () => m.remove.mutateAsync(block),
                            }),
                        },
                      ]}
                    />
                  )
                }
              >
                <ul>
                  {m.members
                    .filter((member) => member.block_id === block.id)
                    .map((member) => {
                      const assignment = m.plan.assignments.find(
                        (row) => row.id === member.teaching_assignment_id,
                      );
                      return (
                        <li key={String(member.teaching_assignment_id)}>
                          {assignment ? m.assignmentLabel(assignment) : t("analysis.unknown")}
                        </li>
                      );
                    })}
                </ul>
              </RecordRow>
            ))}
          </ul>
        )}
      </Panel>
      {m.editor && (
        <Dialog
          open
          title={t("blocks.edit")}
          description={t("blocks.hint")}
          size="wide"
          onClose={close}
          busy={m.save.isPending}
        >
          <div className="ui-stack">
            <Input
              label={t("blocks.name")}
              value={m.editor.name}
              maxLength={100}
              onChange={(event) =>
                m.setEditor((draft) => draft && { ...draft, name: event.target.value })
              }
              disabled={m.save.isPending}
            />
            <Input
              label={t("studio.search")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <p>{t("blocks.selected", { count: m.editor.members.length })}</p>
            <div className="ui-stack gap-2">
              {m.plan.assignments
                .filter((assignment) =>
                  m
                    .assignmentLabel(assignment)
                    .toLocaleLowerCase()
                    .includes(search.toLocaleLowerCase()),
                )
                .map((assignment) => (
                  <Checkbox
                    key={String(assignment.id)}
                    label={
                      <span>
                        {m.assignmentLabel(assignment)}
                        {m.occupied.has(String(assignment.id)) && (
                          <span className="block text-sm text-(--color-muted-foreground)">
                            {t("blocks.occupied")}
                          </span>
                        )}
                      </span>
                    }
                    checked={m.editor?.members.includes(String(assignment.id)) ?? false}
                    disabled={m.save.isPending || m.occupied.has(String(assignment.id))}
                    onChange={(event) =>
                      m.setEditor(
                        (draft) =>
                          draft && {
                            ...draft,
                            members: event.target.checked
                              ? [...draft.members, String(assignment.id)]
                              : draft.members.filter((id) => id !== assignment.id),
                          },
                      )
                    }
                  />
                ))}
            </div>
            {m.save.isError && <ErrorState error={m.save.error} />}
            <FormActions
              onCancel={close}
              dirty={m.dirty}
              pending={m.save.isPending}
              disabled={
                !m.dirty ||
                !m.editor.name.trim() ||
                m.editor.members.length < 2 ||
                m.editor.members.length > 200
              }
              submitLabel={t("blocks.save")}
              onSubmit={() => m.save.mutate()}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
