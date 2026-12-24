import type { Row } from "@bod/core";

import {
  Button,
  ContentColumns,
  DetailList,
  ErrorState,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  rowLabel,
  useTranslation,
  ValueText,
  ViewSwitcher,
} from "@bod/core";

import { PriorityEditor } from "../components/PriorityEditor";
import { RuleCard } from "../components/RuleCard";
import { usePlanningPreferences } from "../hooks/usePlanningPreferences";
import { scopedPreferences } from "../options";
import "../styles.css";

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
    search,
    setSearch,
    term,
    cards,
  } = model;
  if (model.loading) return <LoadingState>{t("priority.loading")}</LoadingState>;
  if (model.error) return <ErrorState error={model.error} onRetry={model.retry} />;
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          variant="page"
          title={t("priority.title")}
          description={t(
            category === "overview"
              ? "priority.visual.description"
              : category === "required"
                ? "priority.visual.requiredHint"
                : "priority.visual.preferenceHint",
          )}
          actions={
            <div className="page-actions">
              <ValueText>
                {t("priority.visual.activeCount", {
                  count: rows.filter((row) => Number(row.weight) > 0).length,
                })}
              </ValueText>
              {writable && !!missingDefaults.length && (
                <Button isLoading={install.isPending} onClick={() => install.mutate()}>
                  {t("priority.installDefaults")}
                </Button>
              )}
            </div>
          }
        />
        <div className="ui-form-grid" data-layout="filters">
          <div className="ui-field">
            <ViewSwitcher
              label={t("priority.category")}
              value={category}
              onChange={setCategory}
              items={[
                { id: "overview", title: t("priority.visual.overview") },
                { id: "required", title: t("priority.required") },
                { id: "preferences", title: t("priority.preferences") },
              ]}
            />
          </div>
          <Input
            type="search"
            aria-label={t("priority.visual.search")}
            placeholder={t("priority.visual.search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {!!missingDefaults.length && (
          <p>{t("priority.missingDefaults", { count: missingDefaults.length })}</p>
        )}
        {install.isError && <ErrorState error={install.error} onRetry={overview.retry} />}
        {install.isSuccess && (
          <p role="status">
            {t("priority.defaultsInstalled", { count: install.data.created_rule_ids.length })}
          </p>
        )}
        {!writable && <p>{t("studio.readOnlyHint")}</p>}
        {remove.isError && <ErrorState error={remove.error} />}
      </Panel>
      {category === "required" && !term && (
        <Panel className="ui-stack">
          <PanelHeader
            title={t("priority.alwaysRequired")}
            description={t("priority.visual.fixedHint")}
          />
          <DetailList
            items={(["collisions", "coverage", "availability", "transfers"] as const).map(
              (key) => ({
                key,
                label: t(`priority.visual.fixed.${key}`),
                value: t(`priority.visual.fixedValue.${key}`),
              }),
            )}
          />
          <p>{t("priority.visual.reviewHint")}</p>
        </Panel>
      )}
      <ContentColumns>
        {cards.map(({ code, definition, allRows, matchingRows, addTeacherLunch }) => (
          <RuleCard
            key={code}
            code={code}
            addTeacherLunch={addTeacherLunch}
            definition={definition}
            rows={matchingRows}
            slots={overview.slots}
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
                onConfirm: () => remove.mutateAsync(row),
              })
            }
          />
        ))}
      </ContentColumns>
      {!cards.length && (
        <Panel>
          <p role="status">{t("priority.visual.noResults")}</p>
        </Panel>
      )}
      {editing &&
        editingDefault &&
        (planning.loading ? (
          <LoadingState>{t("priority.loading")}</LoadingState>
        ) : planning.errors.length ? (
          <ErrorState message={t("priority.referencesFailed")} onRetry={planning.retry} />
        ) : (
          <PriorityEditor
            key={String(editing.row?.id ?? editing.code)}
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
    </div>
  );
}
