import {
  Button,
  Checkbox,
  ChoiceGroup,
  ClearFiltersButton,
  CreateButton,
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
  ValueGroup,
  ValueText,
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
  if (m.loading) return <LoadingState layout="list">{t("planner.loading")}</LoadingState>;
  if (m.error) return <ErrorState error={m.error} onRetry={m.retry} />;
  if (!m.week || (m.plan.assignments.length < m.memberMinimum && !m.blocks.length))
    return (
      <Panel stack>
        <PanelHeader
          variant="page"
          title={t("planner.step.blocks")}
          description={t("blocks.optional")}
        />
        <EmptyState
          title={t(!m.week ? "planner.beforeTeaching" : "planner.beforeBlocks")}
          description={
            !m.week
              ? t("planner.beforeTeachingHint")
              : t("blocks.minimum", { count: m.memberMinimum })
          }
          action={
            <Button onClick={() => onPrepare(!m.week ? "cycle" : "teaching")}>
              {t(!m.week ? "planner.openCycle" : "planner.step.teaching")}
            </Button>
          }
        />
      </Panel>
    );
  return (
    <>
      <Panel stack>
        <PanelHeader
          variant="page"
          title={t("planner.step.blocks")}
          description={t("blocks.optional")}
        />
        <PanelToolbar
          align="end"
          actions={
            !readOnly &&
            m.plan.assignments.length >= m.memberMinimum && (
              <CreateButton
                isLoading={m.open.isPending}
                onClick={() => {
                  m.open.mutate(undefined);
                }}
              >
                {t("planner.newBlock")}
              </CreateButton>
            )
          }
        >
          {m.weeks.length > 1 &&
            (m.weeks.length <= 4 ? (
              <ChoiceGroup
                label={t("planner.blocksWeek")}
                variant="filter"
                layout="scroll"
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
        </PanelToolbar>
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
                              feedback: "removed",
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
          description={t("blocks.hint", { code: String(m.week.code), count: m.memberMinimum })}
          onClose={close}
          busy={m.save.isPending}
        >
          <Stack>
            <Input
              required
              label={t("blocks.name")}
              value={m.editor.name}
              maxLength={m.nameLimit}
              onChange={(event) =>
                m.setEditor((draft) => draft && { ...draft, name: event.target.value })
              }
              disabled={m.save.isPending}
            />
            <PanelToolbar>
              <Input
                aria-label={t("studio.search")}
                placeholder={t("studio.search")}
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
            {((m.editor.members.length > 0 && m.editor.members.length < m.memberMinimum) ||
              m.editor.members.length >= m.memberLimit ||
              (m.editor.members.length >= m.memberMinimum && !m.editor.name.trim())) && (
              <SupportingText
                role="status"
                tone={m.editor.members.length >= m.memberLimit ? "warning" : undefined}
              >
                {m.editor.members.length >= m.memberLimit
                  ? t("blocks.limit", { count: m.memberLimit })
                  : m.editor.members.length < m.memberMinimum
                    ? t("blocks.minimum", { count: m.memberMinimum })
                    : t("blocks.needName")}
              </SupportingText>
            )}
            <Stack spacing="related">
              {!m.visibleAssignments.length && (
                <EmptyState
                  title={t(
                    m.selectedOnly && !m.editor.members.length
                      ? "blocks.noneSelected"
                      : "loads.noMatches",
                  )}
                  action={
                    <ClearFiltersButton onClick={() => m.filterSelection(false)}>
                      {t("studio.resetFilters")}
                    </ClearFiltersButton>
                  }
                />
              )}
              {m.visibleAssignments.map((assignment) => {
                const id = String(assignment.id);
                const facts = m.assignmentFacts(assignment);
                const selected = m.editor?.members.includes(id) ?? false;
                const occupied = m.occupied.has(id);
                return (
                  <Checkbox
                    key={id}
                    label={
                      <span className="ui-stack" data-spacing="label">
                        <strong>{facts.subject}</strong>
                        <ValueGroup>
                          <ValueText kind="group">{facts.group}</ValueText>
                          <ValueText kind="person">{facts.teacher}</ValueText>
                        </ValueGroup>
                        {occupied && (
                          <SupportingText as="span" className="block">
                            {t("blocks.occupied")}
                          </SupportingText>
                        )}
                      </span>
                    }
                    checked={selected}
                    disabled={
                      m.save.isPending ||
                      occupied ||
                      (!selected && (m.editor?.members.length ?? 0) >= m.memberLimit)
                    }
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
                );
              })}
            </Stack>
            {m.continuation.total > m.continuation.pageSize && <MoreRows {...m.continuation} />}
            {m.save.isError && <ErrorState error={m.save.error} />}
            <FormActions
              onCancel={close}
              dirty={m.dirty}
              pending={m.save.isPending}
              disabled={!m.dirty || !m.valid}
              submitLabel={t("blocks.save")}
              onSubmit={() => m.save.mutate()}
            />
          </Stack>
        </Dialog>
      )}
    </>
  );
}
