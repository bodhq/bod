import {
  Button,
  Checkbox,
  ChoiceGroup,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  MoreRows,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  RowActions,
  Select,
  Stack,
  SupportingText,
  useConfirm,
  useDiscardChanges,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";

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
      <Panel stack>
        <PanelHeader
          variant="page"
          title={t("planner.step.blocks")}
          description={t("blocks.optional")}
          actions={
            !readOnly && (
              <Button
                isLoading={m.open.isPending}
                onClick={() => {
                  m.open.mutate(undefined);
                }}
              >
                {t("planner.newBlock")}
              </Button>
            )
          }
        />
        {m.weeks.length > 1 &&
          (m.weeks.length <= 4 ? (
            <ChoiceGroup
              label={t("planner.blocksWeek")}
              variant="filter"
              layout="wrap"
              value={String(m.week.id)}
              onChange={m.setWeekId}
              disabled={m.open.isPending}
              options={m.weeks.map((week) => ({
                value: String(week.id),
                label: t("loads.week", { code: String(week.code) }),
              }))}
            />
          ) : (
            <Select
              disabled={m.open.isPending}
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
          ))}
        {m.open.isError && <ErrorState error={m.open.error} />}
        {m.remove.isError && <ErrorState error={m.remove.error} />}
        {!m.blocks.length ? (
          <EmptyState title={t("blocks.empty")} description={t("blocks.example")} />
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
          title={t(m.open.variables ? "blocks.edit" : "planner.newBlock")}
          description={t("blocks.hint", { code: String(m.week.code) })}
          size="wide"
          onClose={close}
          busy={m.save.isPending}
        >
          <Stack>
            <Input
              label={t("blocks.name")}
              value={m.editor.name}
              maxLength={100}
              onChange={(event) =>
                m.setEditor((draft) => draft && { ...draft, name: event.target.value })
              }
              disabled={m.save.isPending}
            />
            <PanelToolbar>
              <Input
                label={t("studio.search")}
                type="search"
                fieldWidth="standard"
                value={m.search}
                onChange={(event) => m.filterSearch(event.target.value)}
              />
              <ChoiceGroup
                variant="filter"
                layout="scroll"
                label={t("blocks.assignments")}
                value={m.selectedOnly ? "selected" : "all"}
                onChange={(value) => m.filterSelection(value === "selected")}
                options={[
                  { value: "all", label: t("blocks.assignments") },
                  {
                    value: "selected",
                    label: t("blocks.selected", { count: m.editor.members.length }),
                  },
                ]}
              />
            </PanelToolbar>
            <Stack spacing="related">
              {!m.visibleAssignments.length && <EmptyState title={t("loads.noMatches")} />}
              {m.visibleAssignments.map((assignment) => (
                <Checkbox
                  key={String(assignment.id)}
                  label={
                    <span>
                      {m.assignmentLabel(assignment)}
                      {m.occupied.has(String(assignment.id)) && (
                        <SupportingText as="span" className="block">
                          {t("blocks.occupied")}
                        </SupportingText>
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
            </Stack>
            {m.continuation.total > m.continuation.pageSize && <MoreRows {...m.continuation} />}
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
          </Stack>
        </Dialog>
      )}
    </>
  );
}
