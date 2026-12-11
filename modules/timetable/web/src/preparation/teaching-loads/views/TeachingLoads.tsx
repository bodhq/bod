import {
  Badge,
  BadgeGroup,
  Button,
  ButtonLink,
  Checkbox,
  ContentColumns,
  Distribution,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  RecordDialog,
  Select,
  useTranslation,
  ValueText,
} from "@bod/core";
import { TeacherQualifications } from "@bod/school";

import { AssignmentRequestsButton } from "../../assignment-requests/AssignmentRequests";
import { TeachingLoadValue } from "../TeachingLoadValue";
import { useTeachingLoads } from "../useTeachingLoads";

export function TeachingLoads({
  planId,
  readOnly,
  onSetCycle,
}: {
  planId: string;
  readOnly: boolean;
  onSetCycle?: () => void;
}) {
  const { t } = useTranslation("timetable");
  const {
    focused,
    clearFocus,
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
    teacherTotals,
    saveAssignment,
  } = useTeachingLoads({ planId });
  if (data.loading) return <LoadingState>{t("loads.loading")}</LoadingState>;
  if (data.error) return <ErrorState error={data.error} onRetry={data.retry} />;
  if (!weeks.length && onSetCycle)
    return (
      <EmptyState
        title={t("planner.beforeTeaching")}
        description={t("planner.beforeTeachingHint")}
        action={<Button onClick={onSetCycle}>{t("planner.openCycle")}</Button>}
      />
    );
  return (
    <section className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={t("loads.title")}
          description={t(readOnly ? "loads.lockedHint" : "loads.description")}
          actions={
            <div className="page-actions">
              <AssignmentRequestsButton />
              <TeacherQualifications
                teachers={qualificationTeachers}
                subjects={qualificationSubjects}
                initialTeacher={teacher}
              />
              {focused && (
                <Button variant="secondary" onClick={clearFocus}>
                  {t("loads.showAll")}
                </Button>
              )}
              {readOnly ? (
                <ButtonLink
                  variant="secondary"
                  href={`/app/timetable?view=manage&step=versions&plan=${encodeURIComponent(planId)}`}
                >
                  {t("loads.openCanvas")}
                </ButtonLink>
              ) : groupsAvailable ? (
                <Button onClick={() => setEditor({})}>{t("loads.add")}</Button>
              ) : undefined}
            </div>
          }
        />
        <BadgeGroup>
          {readOnly && (
            <Badge kind="locked" tone="info">
              {t("loads.locked")}
            </Badge>
          )}
          <ValueText>
            {t("loads.count", { count: focused ? rows.length : assignments.length })}
          </ValueText>
          {!focused && !!missing && (
            <ValueText tone="warning">{t("loads.missingCount", { count: missing })}</ValueText>
          )}
        </BadgeGroup>
        {focused ? (
          <Badge kind="status" tone="info">
            {t("loads.focused")}
          </Badge>
        ) : (
          <>
            <div className="ui-form-grid" data-layout="filters">
              <Input
                label={t("loads.search")}
                placeholder={t("loads.searchPlaceholder")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <Select
                searchable
                label={t("loads.groupScope")}
                value={group}
                onValueChange={setGroup}
              >
                <option value="">{t("loads.allGroups")}</option>
                {groupOptions.map(({ id, label }) => (
                  <option key={id} value={id}>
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
            <Checkbox
              label={t("loads.incompleteOnly")}
              checked={incompleteOnly}
              onChange={(event) => setIncompleteOnly(event.target.checked)}
            />
          </>
        )}
        {!weeks.length ? (
          <p className="text-sm text-(--color-warning)">{t("loads.noWeeks")}</p>
        ) : (
          !readOnly && (
            <p className="text-sm text-(--color-muted-foreground)">
              {t("loads.hoursHint")} {t("commands.loadHint")}
            </p>
          )
        )}
      </Panel>
      {!groupsAvailable && (
        <EmptyState
          title={t("setup.needGroups")}
          description={t("setup.groupsHint")}
          action={
            <ButtonLink variant="primary" href="/app/timetable?view=manage&step=groups">
              {t("setup.openGroups")}
            </ButtonLink>
          }
        />
      )}
      <ContentColumns as="section" aria-label={t("loads.title")}>
        {rows.map((row) => (
          <Panel as="article" key={String(row.id)} className="ui-stack">
            <PanelHeader
              title={label(row.subject_id, "subjects", t("loads.subject"))}
              level="h3"
              actions={
                !readOnly && (
                  <Button variant="secondary" size="sm" onClick={() => setEditor({ row })}>
                    {t("loads.edit")}
                  </Button>
                )
              }
            />
            <BadgeGroup>
              <Badge kind="group">{label(row.group_id, "teaching_groups", t("loads.group"))}</Badge>
              <Badge kind="person">{teacherName(row.teacher_id)}</Badge>
              {!!row.required_room_type_code && (
                <Badge kind="room">
                  {label(row.required_room_type_code, "room_types", t("loads.type"))}
                </Badge>
              )}
            </BadgeGroup>
            {(Number(row.consecutive_periods ?? 1) > 1 || row.preferred_start_position != null) && (
              <BadgeGroup aria-label={t("loads.rules")}>
                {Number(row.consecutive_periods ?? 1) > 1 && (
                  <Badge kind="count" tone="info">
                    {t("loads.block", { count: Number(row.consecutive_periods) })}
                  </Badge>
                )}
                {row.preferred_start_position != null && (
                  <Badge>
                    {t("loads.start", { position: String(row.preferred_start_position) })}
                  </Badge>
                )}
              </BadgeGroup>
            )}
            <div className="ui-stack">
              {weeks.map((week) => {
                const load = data.loads.find(
                  (load) =>
                    load.teaching_assignment_id === row.id && load.cycle_week_id === week.id,
                );
                return (
                  <TeachingLoadValue
                    key={`${row.id}:${week.id}`}
                    assignment={row}
                    label={t("loads.assignmentLabel", {
                      subject: label(row.subject_id, "subjects", t("loads.subject")),
                      group: label(row.group_id, "teaching_groups", t("loads.group")),
                    })}
                    week={week}
                    current={load}
                    readOnly={readOnly}
                  />
                );
              })}
            </div>
          </Panel>
        ))}
      </ContentColumns>
      {!rows.length && (
        <EmptyState
          title={t(assignments.length ? "loads.noMatches" : "loads.empty")}
          description={t(assignments.length ? "loads.noMatchesHint" : "loads.emptyHint")}
        />
      )}
      {!focused && assignments.length > 0 && (
        <Panel className="ui-stack">
          <PanelHeader
            level="h3"
            title={t("loads.distribution")}
            description={t("loads.distributionHint")}
          />
          <Distribution label={t("loads.distributionLabel")} items={teacherTotals} />
        </Panel>
      )}
      {editor && (
        <RecordDialog
          title={t(editor.row ? "loads.edit" : "loads.add")}
          description={t("loads.editorHint")}
          editing={!!editor.row}
          initial={editor.row ?? {}}
          fields={fields}
          onClose={() => setEditor(null)}
          onSave={saveAssignment}
        />
      )}
    </section>
  );
}
