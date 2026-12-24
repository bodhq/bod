import type { useTeachingLoadDrafts } from "../hooks/useTeachingLoadDrafts";

import {
  Button,
  ButtonLink,
  ChoiceGroup,
  ClearFiltersButton,
  DataTable,
  type DataTableColumn,
  DisclosureSummary,
  Distribution,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  NavigationLink,
  Panel,
  RecordDialog,
  type Row,
  Select,
  usePermissions,
  useRecordScope,
  useTranslation,
  ValueText,
} from "@bod/core";
import { TeacherQualifications } from "@bod/school";
import { Pencil, Plus, Settings2, SlidersHorizontal } from "lucide-react";
import { useState } from "react";

import { AssignmentRequestsButton } from "../../assignment-requests/views/AssignmentRequests";
import { TeachingLoadValue } from "../components/TeachingLoadValue";
import { WorkloadBatch } from "../components/WorkloadBatch";
import { useTeachingLoads } from "../hooks/useTeachingLoads";

export function TeachingLoads({
  drafts,
  planId,
  editingBatch,
  setBatchPlan,
  readOnly,
  onSetCycle,
}: {
  drafts: ReturnType<typeof useTeachingLoadDrafts>;
  planId: string;
  editingBatch: boolean;
  setBatchPlan: (id: string) => void;
  readOnly: boolean;
  onSetCycle?: () => void;
}) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const scope = useRecordScope();
  const [toolsOpen, toggleTools] = useState(false);
  const canEdit = can("timetable.edit");
  const model = useTeachingLoads({ planId });
  const {
    focused,
    filtered,
    clearFilters,
    missingGroup,
    groupsAvailable,
    qualificationTeachers,
    qualificationSubjects,
    data,
    teacher,
    group,
    incompleteOnly,
    setIncompleteOnly,
    editor,
    setEditor,
    assignments,
    weeks,
    label,
    teacherName,
    rows,
    missing,
    matchingCount,
    loadByWeek,
    initialTeacher,
    fields,
    equipmentControl: EquipmentControl,
    teacherTotals,
    saveAssignment,
  } = model;
  if (data.loading) return <LoadingState>{t("loads.loading")}</LoadingState>;
  if (data.error)
    return (
      <Panel className="ui-stack">
        <ErrorState error={data.error} onRetry={data.retry} />
        {editingBatch && (
          <div className="page-actions">
            <Button variant="secondary" onClick={() => setBatchPlan("")}>
              {t("loads.title")}
            </Button>
          </div>
        )}
      </Panel>
    );
  if (missingGroup && !editingBatch)
    return (
      <EmptyState
        title={t("loads.unavailableGroup")}
        action={
          <ClearFiltersButton onClick={clearFilters}>{t("loads.showAll")}</ClearFiltersButton>
        }
      />
    );
  if (!weeks.length && onSetCycle)
    return (
      <EmptyState
        title={t("planner.beforeTeaching")}
        description={t("planner.beforeTeachingHint")}
        action={
          <Button
            onClick={() => {
              setBatchPlan("");
              onSetCycle();
            }}
          >
            {t("planner.openCycle")}
          </Button>
        }
      />
    );
  if (editingBatch)
    return (
      <WorkloadBatch
        close={() => setBatchPlan("")}
        key={planId}
        plan={planId}
        assignments={drafts.count ? assignments : rows}
        drafts={drafts.count ? drafts : undefined}
        weeks={weeks}
        loads={data.loads}
        title={(row) =>
          [
            label(row.group_id, "teaching_groups", t("loads.group")),
            label(row.subject_id, "subjects", t("loads.subject")),
            teacherName(row.teacher_id),
          ].join(" / ")
        }
      />
    );
  const hourColumn = (items: Row[]): DataTableColumn<Row> => ({
    key: items.length === 1 ? String(items[0]?.id) : "hours",
    label:
      items.length === 1 ? t("loads.column", { code: String(items[0]?.code) }) : t("loads.hours"),
    render: (row) => (
      <div className="ui-stack gap-2">
        {items.map((week) => (
          <TeachingLoadValue
            drafts={drafts}
            review={() => setBatchPlan(planId)}
            key={String(week.id)}
            assignment={row}
            label={t("loads.assignmentLabel", {
              subject: label(row.subject_id, "subjects", t("loads.subject")),
              group: label(row.group_id, "teaching_groups", t("loads.group")),
            })}
            showWeek={items.length > 1}
            week={week}
            current={loadByWeek.get(`${row.id}:${week.id}`)}
            readOnly={readOnly || !canEdit}
          />
        ))}
      </div>
    ),
  });
  const hourColumns =
    weeks.length === 2 ? weeks.map((week) => hourColumn([week])) : [hourColumn(weeks)];
  return (
    <Panel className="ui-stack" data-compact="true">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {focused ? (
          <ValueText emphasis tone="info">
            {t("loads.focused")}
          </ValueText>
        ) : assignments.length ? (
          <ChoiceGroup
            label={t("loads.status")}
            variant="filter"
            stretch={false}
            layout="wrap"
            value={incompleteOnly ? "missing" : "all"}
            onChange={(value) => setIncompleteOnly(value === "missing")}
            options={[
              { value: "all", label: t("loads.count", { count: matchingCount }) },
              {
                value: "missing",
                label: t("loads.missingCount", { count: missing }),
                tone: missing ? "warning" : undefined,
              },
            ]}
          />
        ) : (
          <ValueText>{t("loads.description")}</ValueText>
        )}
        <div className="page-actions">
          <NavigationButton
            size="default"
            aria-expanded={toolsOpen}
            onClick={() => toggleTools(!toolsOpen)}
          >
            <Settings2 size={16} aria-hidden="true" />
            {t("loads.tools")}
          </NavigationButton>
          {readOnly ? (
            <NavigationLink
              href={`/app/timetable?view=manage&step=versions&plan=${encodeURIComponent(planId)}`}
            >
              {t("loads.openCanvas")}
            </NavigationLink>
          ) : groupsAvailable && canEdit ? (
            <Button onClick={() => setEditor({})}>
              <Plus size={16} aria-hidden="true" />
              {t("loads.add")}
            </Button>
          ) : undefined}
        </div>
      </div>
      {toolsOpen && (
        <div className="ui-stack" data-compact="true">
          <div className="page-actions">
            {!drafts.count && !readOnly && canEdit && !!weeks.length && !!rows.length && (
              <Button variant="secondary" onClick={() => setBatchPlan(planId)}>
                {t("workload.batch")}
              </Button>
            )}
            <AssignmentRequestsButton />
            <TeacherQualifications
              teachers={qualificationTeachers}
              subjects={qualificationSubjects}
              initialTeacher={teacher}
            />
          </div>
          {!focused && assignments.length > 0 && (
            <details>
              <DisclosureSummary>{t("loads.distribution")}</DisclosureSummary>
              <p>{t("loads.distributionHint")}</p>
              <Distribution label={t("loads.distributionLabel")} items={teacherTotals} />
            </details>
          )}
          {!readOnly && (
            <>
              <ValueText>{t("commands.loadHint")}</ValueText>
              <ValueText>{t("loads.editorHint")}</ValueText>
            </>
          )}
        </div>
      )}
      {readOnly && (
        <div className="page-actions">
          <ValueText kind="locked" tone="info">
            {t("loads.locked")}
          </ValueText>
          <ValueText>{t("loads.lockedHint")}</ValueText>
        </div>
      )}
      {drafts.count > 0 && (
        <>
          <p role="status">{t("loads.sessionHint")}</p>
          <div className="page-actions">
            {!readOnly && canEdit && (
              <Button onClick={() => setBatchPlan(planId)}>
                {t("loads.unsaved", { count: drafts.count })}
              </Button>
            )}
            <NavigationButton size="default" onClick={drafts.discard}>
              {t("loads.discard")}
            </NavigationButton>
          </div>
        </>
      )}
      {!focused && (assignments.length > 0 || filtered) && <TeachingLoadFilters model={model} />}
      {focused && (
        <ClearFiltersButton onClick={clearFilters}>{t("loads.showAll")}</ClearFiltersButton>
      )}
      {!weeks.length && <ValueText tone="warning">{t("loads.noWeeks")}</ValueText>}
      {!groupsAvailable && (
        <EmptyState
          title={t("setup.needGroups")}
          description={
            can("school.manage")
              ? t("setup.groupsHint")
              : t("loads.askGroups", { year: scope?.interval.label ?? "" })
          }
          action={
            can("school.manage") && (
              <ButtonLink
                variant="primary"
                href={`/app/timetable?view=manage&step=groups&schoolYear=${encodeURIComponent(String(scope?.defaults.school_year_id ?? ""))}&plan=${encodeURIComponent(planId)}`}
              >
                {t("setup.openGroups")}
              </ButtonLink>
            )
          }
        />
      )}
      {rows.length > 0 && (
        <DataTable
          compact
          label={t("loads.title")}
          rows={rows}
          getKey={(row) => String(row.id)}
          columns={[
            {
              key: "subject",
              label: t("loads.subject"),
              render: (row) => (
                <div className="ui-stack gap-1">
                  {label(row.subject_id, "subjects", t("loads.subject"))}
                  {!!row.required_room_type_code && (
                    <ValueText>
                      {label(row.required_room_type_code, "room_types", t("loads.type"))}
                    </ValueText>
                  )}
                  {EquipmentControl && (
                    <EquipmentControl
                      value={row.required_fixed_equipment}
                      label={t("loads.equipment")}
                    />
                  )}
                  {Number(row.consecutive_periods ?? 1) > 1 && (
                    <ValueText>
                      {t("loads.block", { count: Number(row.consecutive_periods) })}
                    </ValueText>
                  )}
                  {row.preferred_start_position != null && (
                    <ValueText>
                      {t("loads.start", { position: String(row.preferred_start_position) })}
                    </ValueText>
                  )}
                </div>
              ),
            },
            {
              key: "group",
              label: t("loads.groupScope"),
              render: (row) => label(row.group_id, "teaching_groups", t("loads.group")),
            },
            {
              key: "teacher",
              label: t("loads.teacher"),
              render: (row) => teacherName(row.teacher_id),
            },
            ...hourColumns,
          ]}
          actions={
            readOnly || !canEdit
              ? undefined
              : (row) => {
                  const editLabel = t("loads.editLabel", {
                    subject: label(row.subject_id, "subjects", t("loads.subject")),
                    group: label(row.group_id, "teaching_groups", t("loads.group")),
                    teacher: teacherName(row.teacher_id),
                  });
                  return (
                    <NavigationButton
                      title={editLabel}
                      aria-label={editLabel}
                      onClick={() => setEditor({ row })}
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </NavigationButton>
                  );
                }
          }
        />
      )}
      {groupsAvailable && !rows.length && (
        <EmptyState
          title={t(assignments.length ? "loads.noMatches" : "loads.empty")}
          description={t(assignments.length ? "loads.noMatchesHint" : "loads.emptyHint")}
        />
      )}
      {editor && (
        <RecordDialog
          title={t(editor.row ? "loads.edit" : "loads.add")}
          advancedFields={[
            "required_room_type_code",
            "required_fixed_equipment",
            "preferred_start_position",
          ]}
          editing={!!editor.row}
          initial={
            editor.row ?? {
              ...(group ? { group_id: group } : {}),
              ...(initialTeacher ? { teacher_id: initialTeacher } : {}),
            }
          }
          fields={fields}
          onClose={() => setEditor(null)}
          onSave={saveAssignment}
        />
      )}
    </Panel>
  );
}

function TeachingLoadFilters({ model }: { model: ReturnType<typeof useTeachingLoads> }) {
  const { t } = useTranslation("timetable");
  const [expanded, setExpanded] = useState(false);
  const {
    search,
    setSearch,
    teacher,
    setTeacher,
    group,
    setGroup,
    groupOptions,
    teacherTotals,
    filtered,
    clearFilters,
  } = model;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-0 flex-1 basis-52">
        <Input
          type="search"
          aria-label={t("loads.search")}
          placeholder={t("loads.search")}
          aria-description={t("loads.searchPlaceholder")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {(!group || !teacher) && (
        <div className="sm:hidden">
          <NavigationButton
            title={t("loads.filters")}
            aria-label={t("loads.filters")}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
          </NavigationButton>
        </div>
      )}
      <div
        className={
          expanded || group ? "min-w-0 flex-1 basis-52" : "min-w-0 flex-1 basis-52 max-sm:hidden"
        }
      >
        <Select
          searchable
          aria-label={t("loads.groupScope")}
          value={group}
          onValueChange={setGroup}
        >
          <option value="">{t("loads.allGroups")}</option>
          {groupOptions.map(({ id, label, category }) => (
            <option data-category={category} key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <div
        className={
          expanded || teacher ? "min-w-0 flex-1 basis-52" : "min-w-0 flex-1 basis-52 max-sm:hidden"
        }
      >
        <Select
          searchable
          aria-label={t("loads.teacher")}
          value={teacher}
          onValueChange={setTeacher}
        >
          <option value="">{t("loads.allTeachers")}</option>
          {teacherTotals.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      {filtered && (
        <ClearFiltersButton onClick={clearFilters}>{t("loads.showAll")}</ClearFiltersButton>
      )}
    </div>
  );
}
