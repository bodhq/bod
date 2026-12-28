import type { useTeachingLoadDrafts } from "../hooks/useTeachingLoadDrafts";

import {
  Button,
  ButtonLink,
  CancelButton,
  ClearFiltersButton,
  CreateButton,
  DataTable,
  type DataTableColumn,
  DetailPopover,
  DetailSection,
  Dialog,
  Distribution,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordDialog,
  type Row,
  SaveBar,
  Stack,
  SupportingText,
  usePermissions,
  useRecordScope,
  useTranslation,
  ValueText,
} from "@bod/core";
import { TeacherQualifications } from "@bod/school";
import { Info, Pencil, Settings2 } from "lucide-react";
import { useState } from "react";

import { AssignmentRequestsButton } from "../../assignment-requests/views/AssignmentRequests";
import { TeachingLoadFilters } from "../components/TeachingLoadFilters";
import { TeachingLoadValue } from "../components/TeachingLoadValue";
import { WorkloadBatch } from "../components/WorkloadBatch";
import { useTeachingLoads } from "../hooks/useTeachingLoads";

// pri prvni zmene muze nova lista prekryt prave upravovane pole
function revealEditedHours(status: HTMLElement | null) {
  const bar = status?.parentElement;
  const input = document.activeElement;
  if (!bar || !(input instanceof HTMLInputElement) || !input.closest(".load-edit")) return;
  if (
    bar.parentElement?.contains(input) &&
    input.getBoundingClientRect().bottom > bar.getBoundingClientRect().top
  ) {
    input.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  }
}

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
    editor,
    setEditor,
    assignments,
    weeks,
    label,
    teacherName,
    rows,
    loadByWeek,
    initialTeacher,
    fields,
    equipmentControl: EquipmentControl,
    teacherTotals,
    saveAssignment,
  } = model;
  if (data.loading) return <LoadingState layout="list">{t("loads.loading")}</LoadingState>;
  if (data.error)
    return (
      <Panel stack>
        <ErrorState error={data.error} onRetry={data.retry} />
        {editingBatch && (
          <div className="page-actions">
            <NavigationButton size="default" onClick={() => setBatchPlan("")}>
              {t("loads.title")}
            </NavigationButton>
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
    numeric: readOnly || !canEdit,
    label:
      items.length === 1 ? t("loads.column", { code: String(items[0]?.code) }) : t("loads.hours"),
    render: (row) => (
      <Stack spacing="related">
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
      </Stack>
    ),
  });
  const hourColumns =
    weeks.length <= 3 ? weeks.map((week) => hourColumn([week])) : [hourColumn(weeks)];
  const editable = !readOnly && canEdit;
  const summary = t("loads.summary", {
    assignments: rows.length,
    groups: new Set(rows.map((row) => row.group_id)).size,
    teachers: new Set(rows.map((row) => row.teacher_id)).size,
  });
  return (
    <Panel stack="compact">
      <PanelHeader
        variant="page"
        title={t("loads.title")}
        description={assignments.length ? summary : t("loads.description")}
        actions={
          <>
            <NavigationButton
              size="default"
              aria-haspopup="dialog"
              onClick={() => toggleTools(true)}
            >
              <Settings2 size={16} aria-hidden="true" />
              {t("loads.tools")}
            </NavigationButton>
            {editable && !!weeks.length && !!assignments.length && (
              <Button
                variant="secondary"
                disabled={!!drafts.count || !rows.length}
                onClick={() => setBatchPlan(planId)}
              >
                {t("workload.batch")}
              </Button>
            )}
            {editable && groupsAvailable && (assignments.length > 0 || filtered) ? (
              <CreateButton onClick={() => setEditor({})}>{t("loads.add")}</CreateButton>
            ) : undefined}
          </>
        }
      />
      {focused ? (
        <ValueText emphasis tone="info">
          {t("loads.focused")}
        </ValueText>
      ) : null}

      {toolsOpen && (
        <Dialog open title={t("loads.tools")} onClose={() => toggleTools(false)} showCancel>
          <Stack spacing="compact">
            <div className="page-actions">
              <AssignmentRequestsButton />
              <TeacherQualifications
                teachers={qualificationTeachers}
                subjects={qualificationSubjects}
                initialTeacher={teacher}
              />
            </div>
            {!focused && assignments.length > 0 && (
              <DetailSection title={t("loads.distribution")}>
                <SupportingText>{t("loads.distributionHint")}</SupportingText>
                <Distribution label={t("loads.distributionLabel")} items={teacherTotals} />
              </DetailSection>
            )}
            <SupportingText>{t("loads.hoursHint")}</SupportingText>
            {editable && (
              <>
                <ValueText>{t("commands.loadHint")}</ValueText>
                <ValueText>{t("loads.sessionHint")}</ValueText>
                <ValueText>{t("loads.editorHint")}</ValueText>
              </>
            )}
          </Stack>
        </Dialog>
      )}
      {!focused && (assignments.length > 0 || filtered) && <TeachingLoadFilters model={model} />}
      {focused && (
        <ClearFiltersButton onClick={clearFilters}>{t("loads.showAll")}</ClearFiltersButton>
      )}
      {!weeks.length && <ValueText tone="warning">{t("loads.noWeeks")}</ValueText>}
      {!groupsAvailable && !!assignments.length && (
        <ValueText tone="warning">{t("planner.groupsUnavailable")}</ValueText>
      )}
      {!groupsAvailable && !assignments.length && (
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
        <div className="load-matrix ui-uniform-rows" data-weeks={hourColumns.length}>
          <DataTable
            compact
            label={t("loads.title")}
            rows={rows}
            getKey={(row) => String(row.id)}
            columns={[
              {
                key: "subject",
                label: t("loads.subject"),
                render: (row) => {
                  const subject = label(row.subject_id, "subjects", t("loads.subject"));
                  const hasEquipment =
                    EquipmentControl &&
                    row.required_fixed_equipment &&
                    typeof row.required_fixed_equipment === "object" &&
                    Object.keys(row.required_fixed_equipment).length > 0;
                  const hasRequirements =
                    !!row.required_room_type_code ||
                    !!hasEquipment ||
                    Number(row.consecutive_periods ?? 1) > 1 ||
                    row.preferred_start_position != null;
                  const title = t("loads.requirements", {
                    subject,
                    group: label(row.group_id, "teaching_groups", t("loads.group")),
                  });
                  return (
                    <div className="load-subject">
                      <span>{subject}</span>
                      {hasRequirements && (
                        <DetailPopover
                          title={title}
                          trigger={(trigger) => (
                            <NavigationButton {...trigger} aria-label={title}>
                              <Info size={16} aria-hidden="true" />
                            </NavigationButton>
                          )}
                        >
                          <Stack spacing="related">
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
                                {t("loads.start", {
                                  position: String(row.preferred_start_position),
                                })}
                              </ValueText>
                            )}
                          </Stack>
                        </DetailPopover>
                      )}
                    </div>
                  );
                },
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
        </div>
      )}
      {(groupsAvailable || assignments.length > 0) && !rows.length && (
        <EmptyState
          title={t(assignments.length ? "loads.noMatches" : "loads.empty")}
          description={t(assignments.length ? "loads.noMatchesHint" : "loads.emptyHint")}
          action={
            !filtered &&
            editable &&
            groupsAvailable && (
              <CreateButton onClick={() => setEditor({})}>{t("loads.add")}</CreateButton>
            )
          }
        />
      )}
      {drafts.count > 0 && (
        <SaveBar className="load-review">
          <strong ref={revealEditedHours} role="status">
            {t("loads.unsaved", { count: drafts.count })}
          </strong>
          <CancelButton dirty onClick={drafts.discard}>
            {t("loads.discard")}
          </CancelButton>
          {editable && (
            <Button onClick={() => setBatchPlan(planId)}>{t("workload.preview")}</Button>
          )}
        </SaveBar>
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
