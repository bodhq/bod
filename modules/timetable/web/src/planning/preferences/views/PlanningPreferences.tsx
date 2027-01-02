import type { Row } from "@bod/core";

import {
  Button,
  ChoiceGroup,
  ClearFiltersButton,
  DetailList,
  EmptyState,
  ErrorState,
  InlineNotice,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  rowLabel,
  Select,
  Stack,
  SupportingText,
  searchText,
  useContainerMatch,
  usePageCommands,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useRef } from "react";

import { PriorityEditor } from "../components/PriorityEditor";
import { RuleCard } from "../components/RuleCard";
import { usePlanningPreferences } from "../hooks/usePlanningPreferences";
import { scopedPreferences } from "../options";
import "../styles.css";

const fitsRuleFilters = (rem: number) => rem * 42;

export function PlanningPreferences({ version }: { version: Row }) {
  const { t } = useTranslation("timetable");
  const model = usePlanningPreferences(version);
  const {
    overview,
    editing,
    setEditing,
    planning,
    confirm,
    remove,
    install,
    missingDefaults,
    targets,
    ruleName,
    category,
    setCategory,
    writable,
    editingDefault,
    rows,
    setSearch,
    term,
    cards,
  } = model;
  const categories = [
    { value: "overview", label: t("priority.visual.overview") },
    { value: "required", label: t("priority.required") },
    { value: "preferences", label: t("priority.preferences") },
  ];
  usePageCommands(
    model.loading || model.error
      ? undefined
      : categories
          .filter((item) => item.value !== category)
          .map((item) => ({
            id: item.value,
            title: item.label,
            run: () => setCategory(item.value),
          })),
  );
  if (model.loading) return <LoadingState layout="list">{t("priority.loading")}</LoadingState>;
  if (model.error) return <ErrorState error={model.error} onRetry={model.retry} />;
  const fixed = (["collisions", "coverage", "availability", "transfers"] as const)
    .map((key) => ({
      key,
      label: t(`priority.visual.fixed.${key}`),
      value: t(`priority.visual.fixedValue.${key}`),
    }))
    .filter(
      ({ label, value }) =>
        category !== "preferences" &&
        searchText([t("priority.alwaysRequired"), label, value].join(" ")).includes(term),
    );
  const groups = [
    {
      enforcement: "required",
      title: t("priority.required"),
      hint: t("priority.visual.requiredHint"),
    },
    {
      enforcement: "preference",
      title: t("priority.preferences"),
      hint: t("priority.visual.preferenceHint"),
    },
  ];
  return (
    <Stack>
      <Panel stack>
        <PanelHeader
          variant="page"
          title={t("planner.category.preferences")}
          description={t("planner.category.preferencesHint")}
          actions={
            <ValueText>
              {t("priority.visual.activeCount", {
                count: rows.filter((row) => Number(row.weight) > 0).length,
              })}
            </ValueText>
          }
        />
        <RuleFilters model={model} categories={categories} />
        {!!missingDefaults.length && (
          <InlineNotice
            title={t("priority.defaultsTitle")}
            description={t("priority.missingDefaults", { count: missingDefaults.length })}
            actions={
              writable && (
                <Button isLoading={install.isPending} onClick={() => install.mutate()}>
                  {t("priority.installDefaults")}
                </Button>
              )
            }
          />
        )}
        {install.isError && <ErrorState error={install.error} onRetry={overview.retry} />}
        {install.isSuccess && (
          <p role="status">
            {t("priority.defaultsInstalled", { count: install.data.created_rule_ids.length })}
          </p>
        )}
        {!writable && <SupportingText>{t("studio.readOnlyHint")}</SupportingText>}
        {remove.isError && <ErrorState error={remove.error} />}
      </Panel>
      {groups.map(({ enforcement, title, hint }) => {
        const rules = cards.filter(({ definition }) => definition.enforcement === enforcement);
        if (!rules.length) return null;
        return (
          <Panel stack="compact" key={enforcement}>
            <PanelHeader title={title} description={hint} />
            <Panel surface="card" stack className="planner-rules">
              {rules.map(({ code, definition, allRows, matchingRows, addTeacherLunch }) => (
                <RuleCard
                  key={code}
                  code={code}
                  addTeacherLunch={addTeacherLunch}
                  definition={definition}
                  rows={matchingRows}
                  writable={writable}
                  busy={remove.isPending || install.isPending}
                  canAdd={
                    (scopedPreferences.has(code) || !allRows.length) &&
                    (!["prefer_near_office", "prefer_room"].includes(code) || planning.canRooms)
                  }
                  ruleName={ruleName}
                  roomName={(id) => {
                    const room = planning.rows("rooms").find((row) => row.id === id);
                    return room ? rowLabel(room) : t("priority.selectedRoom");
                  }}
                  onEdit={(row) => setEditing({ code, row })}
                  onAdd={() =>
                    setEditing({
                      code,
                      ...(addTeacherLunch ? { scope: "teacher" as const } : {}),
                    })
                  }
                  onRemove={(row) =>
                    confirm({
                      title: t(
                        definition.requires_target ? "commands.removeRule" : "priority.disableRule",
                      ),
                      description: t(
                        definition.requires_target
                          ? "commands.removeRuleHint"
                          : "priority.disableRuleHint",
                      ),
                      confirmLabel: t(
                        definition.requires_target ? "commands.removeRule" : "priority.disableRule",
                      ),
                      destructive: true,
                      feedback: "removed",
                      onConfirm: () => remove.mutateAsync(row),
                    })
                  }
                />
              ))}
            </Panel>
          </Panel>
        );
      })}
      {!!fixed.length && (
        <Panel stack="compact">
          <PanelHeader
            title={t("priority.alwaysRequired")}
            description={t("priority.visual.fixedHint")}
          />
          <DetailList items={fixed} />
          <SupportingText>{t("priority.visual.reviewHint")}</SupportingText>
        </Panel>
      )}
      {!cards.length && !fixed.length && (
        <EmptyState
          title={t(term ? "priority.visual.noResults" : "priority.visual.noOptions")}
          action={
            term ? (
              <ClearFiltersButton onClick={() => setSearch("")}>
                {t("studio.resetFilters")}
              </ClearFiltersButton>
            ) : (
              <Button variant="secondary" onClick={() => setCategory("required")}>
                {t("priority.required")}
              </Button>
            )
          }
        />
      )}
      {editing &&
        editingDefault &&
        (planning.loading ? (
          <LoadingState layout="list">{t("priority.loading")}</LoadingState>
        ) : planning.errors.length ? (
          <ErrorState message={t("priority.referencesFailed")} onRetry={planning.retry} />
        ) : (
          <PriorityEditor
            key={String(editing.row?.id ?? editing.code)}
            slots={overview.slots}
            code={editing.code}
            current={editing.row}
            definition={
              editing.scope
                ? {
                    ...editingDefault,
                    parameters: { ...editingDefault.parameters, scope: editing.scope },
                  }
                : editingDefault
            }
            version={version}
            teachers={overview.names.users ?? {}}
            rooms={Object.fromEntries(
              planning
                .rows("rooms")
                .filter((row) => row.is_active !== false)
                .map((row) => [String(row.id), rowLabel(row)]),
            )}
            targets={targets}
            classes={Object.fromEntries(
              planning
                .rows("teaching_groups")
                .filter((group) => group.source_class_id)
                .map((group) => [String(group.id), String(group.name)]),
            )}
            onClose={() => setEditing(null)}
          />
        ))}
    </Stack>
  );
}

function RuleFilters({
  model,
  categories,
}: {
  model: ReturnType<typeof usePlanningPreferences>;
  categories: { value: string; label: string }[];
}) {
  const { t } = useTranslation("timetable");
  const { category, setCategory, search, setSearch } = model;
  const filterRef = useRef<HTMLDivElement>(null);
  const compact = !useContainerMatch(filterRef, fitsRuleFilters, "viewport");
  return (
    <div ref={filterRef}>
      <div className="ui-filter-surface planner-rule-filters" data-compact={compact || undefined}>
        <Input
          fieldWidth="full"
          type="search"
          aria-label={t("priority.visual.search")}
          placeholder={t("priority.visual.searchShort")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {compact ? (
          <Select aria-label={t("priority.category")} value={category} onValueChange={setCategory}>
            {categories.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        ) : (
          <ChoiceGroup
            variant="filter"
            layout="scroll"
            label={t("priority.category")}
            value={category}
            onChange={setCategory}
            options={categories}
          />
        )}
      </div>
    </div>
  );
}
