import type { useTeachingLoadDrafts } from "../hooks/useTeachingLoadDrafts";

import {
  Badge,
  BadgeGroup,
  Button,
  ButtonLink,
  Checkbox,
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
  PanelHeader,
  RecordDialog,
  type Row,
  Select,
  usePermissions,
  useRecordScope,
  useTranslation,
  ValueText,
} from "@bod/core";
import { TeacherQualifications } from "@bod/school";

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
  const canEdit = can("timetable.edit");
  const {
    focused,
    filtered,
    clearFilters,
    missingGroup,
    groupsAvailable,
    qualificationTeachers,
    qualificationSubjects,
    data,
    search,
    setSearch,
    teacher,
    setTeacher,
    group,
    setGroup,
    groupOptions,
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
    fields,
    equipmentControl: EquipmentControl,
    teacherTotals,
    saveAssignment,
  } = useTeachingLoads({ planId });
  const loadByWeek = new Map(
    data.loads.map((load) => [`${load.teaching_assignment_id}:${load.cycle_week_id}`, load]),
  );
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
        action={<Button onClick={clearFilters}>{t("loads.showAll")}</Button>}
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
      items.length === 1
        ? t("loads.weekHours", { code: String(items[0]?.code) })
        : t("loads.hours"),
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
            readOnly={readOnly}
          />
        ))}
      </div>
    ),
  });
  const hourColumns =
    weeks.length === 2 ? weeks.map((week) => hourColumn([week])) : [hourColumn(weeks)];
  return (
    <section className="ui-stack" data-compact="true">
      <Panel className="ui-stack" data-compact="true">
        <PanelHeader
          title={t("loads.title")}
          description={
            readOnly
              ? t("loads.lockedHint")
              : assignments.length
                ? t("commands.loadHint")
                : t("loads.description")
          }
          actions={
            <>
              {!drafts.count && !readOnly && canEdit && !!weeks.length && !!rows.length && (
                <Button variant="secondary" onClick={() => setBatchPlan(planId)}>
                  {t("workload.batch")}
                </Button>
              )}
              {readOnly ? (
                <NavigationLink
                  href={`/app/timetable?view=manage&step=versions&plan=${encodeURIComponent(planId)}`}
                >
                  {t("loads.openCanvas")}
                </NavigationLink>
              ) : groupsAvailable ? (
                <Button onClick={() => setEditor({})}>{t("loads.add")}</Button>
              ) : undefined}
            </>
          }
        />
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
        {focused ? (
          <Badge kind="status" tone="info">
            {t("loads.focused")}
          </Badge>
        ) : (
          <div className="ui-form-grid" data-layout="filters">
            <Input
              label={t("loads.search")}
              placeholder={t("loads.searchPlaceholder")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Select searchable label={t("loads.groupScope")} value={group} onValueChange={setGroup}>
              <option value="">{t("loads.allGroups")}</option>
              {groupOptions.map(({ id, label, category }) => (
                <option data-category={category} key={id} value={id}>
                  {label}
                </option>
              ))}
            </Select>
            <Select
              searchable
              label={t("loads.teacher")}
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
        )}
        <div className="page-actions">
          <BadgeGroup>
            {readOnly && (
              <Badge kind="locked" tone="info">
                {t("loads.locked")}
              </Badge>
            )}
            <ValueText role="status">{t("loads.count", { count: rows.length })}</ValueText>
            {!!missing && (
              <ValueText tone="warning">{t("loads.missingCount", { count: missing })}</ValueText>
            )}
          </BadgeGroup>
          {!focused && (
            <Checkbox
              label={t("loads.incompleteOnly")}
              checked={incompleteOnly}
              onChange={(event) => setIncompleteOnly(event.target.checked)}
            />
          )}
          {filtered && (
            <NavigationButton size="default" onClick={clearFilters}>
              {t("loads.showAll")}
            </NavigationButton>
          )}
        </div>
        {!weeks.length && <ValueText tone="warning">{t("loads.noWeeks")}</ValueText>}
      </Panel>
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
        <Panel>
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
              readOnly
                ? undefined
                : (row) => (
                    <Button variant="secondary" size="sm" onClick={() => setEditor({ row })}>
                      {t("loads.edit")}
                    </Button>
                  )
            }
          />
        </Panel>
      )}
      {groupsAvailable && !rows.length && (
        <EmptyState
          title={t(assignments.length ? "loads.noMatches" : "loads.empty")}
          description={t(assignments.length ? "loads.noMatchesHint" : "loads.emptyHint")}
        />
      )}
      <div className="page-actions">
        <AssignmentRequestsButton />
        <TeacherQualifications
          teachers={qualificationTeachers}
          subjects={qualificationSubjects}
          initialTeacher={teacher}
        />
      </div>
      {!focused && assignments.length > 0 && (
        <Panel className="ui-stack">
          <details>
            <DisclosureSummary>{t("loads.distribution")}</DisclosureSummary>
            <p>{t("loads.distributionHint")}</p>
            <Distribution label={t("loads.distributionLabel")} items={teacherTotals} />
          </details>
        </Panel>
      )}
      {editor && (
        <RecordDialog
          title={t(editor.row ? "loads.edit" : "loads.add")}
          description={t("loads.editorHint")}
          editing={!!editor.row}
          initial={editor.row ?? (group ? { group_id: group } : {})}
          fields={fields}
          onClose={() => setEditor(null)}
          onSave={saveAssignment}
        />
      )}
    </section>
  );
}
