import {
  Badge,
  BadgeGroup,
  Button,
  ChoiceGroup,
  DayNavigator,
  EmptyState,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  RecordDialog,
  ReferenceOptionsProvider,
  Select,
  schoolDay,
  shortId,
  useTranslation as useModuleTranslation,
  ValueText,
} from "@bod/core";

import { createLesson } from "./api";
import { journalIdentity } from "./journal";
import { LessonPage } from "./LessonPage";
import { useLessonJournal } from "./useLessonJournal";

export function LessonJournal({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  useModuleTranslation("classbook");
  const {
    setSelected,
    reportDirty,
    navigate,
    user,
    can,
    refresh,
    getResource,
    names,
    day,
    setDay,
    group,
    setGroup,
    extra,
    setExtra,
    schedule,
    entriesQuery,
    groups,
    pages,
    completed,
    chosen,
    time,
  } = useLessonJournal({ onDirtyChange });
  return (
    <section className="lesson-journal">
      <Panel as="div" className="ui-stack journal-context">
        <PanelHeader
          title={moduleI18n.t("classbook:copy.dayAndLesson")}
          actions={
            can("classbook.write") ? (
              <Button variant="secondary" onClick={() => setExtra(true)}>
                {moduleI18n.t("classbook:copy.teachingOutsideTheTimetable")}
              </Button>
            ) : undefined
          }
        />
        <div className="journal-toolbar">
          <DayNavigator week value={day} onChange={(value) => navigate(() => setDay(value))} />
          {groups.length > 1 && (
            <Select
              label={moduleI18n.t("classbook:copy.classGroup")}
              value={group}
              onValueChange={(value) => {
                navigate(() => setGroup(value));
              }}
            >
              <option value="">{moduleI18n.t("classbook:copy.allGroups")}</option>
              {groups.map((id) => (
                <option key={id} value={id}>
                  {names.teaching_groups?.[id] ??
                    moduleI18n.t("classbook:copy.group2", { value0: shortId(id) })}
                </option>
              ))}
            </Select>
          )}
          {entriesQuery.isSuccess && !schedule.isLoading && pages.length > 0 && (
            <BadgeGroup aria-label={moduleI18n.t("classbook:copy.dailyRecordStatus")}>
              <ValueText
                tone={pages.length > 0 && completed === pages.length ? "success" : "neutral"}
              >
                {moduleI18n.t("classbook:copy.signed")}
                {completed} {moduleI18n.t("classbook:copy.of")}
                {pages.length}
              </ValueText>
              {pages.length > completed && (
                <ValueText>
                  {moduleI18n.t("classbook:copy.toComplete")}
                  {pages.length - completed}
                </ValueText>
              )}
            </BadgeGroup>
          )}
        </div>
        {chosen && (
          <ChoiceGroup
            label={moduleI18n.t("classbook:copy.lessonsOnTheSelectedDay")}
            className="journal-lesson-list"
            value={chosen.key}
            onChange={(key) => {
              const page = pages.find((item) => item.key === key);
              if (page) navigate(() => setSelected(journalIdentity(page)));
            }}
            options={pages.map((page) => {
              const groupId = page.entry?.group_id ?? page.lesson?.group_id ?? "";
              const subjectId = page.entry?.subject_id ?? page.lesson?.subject_id ?? "";
              const subject =
                names.subjects?.[subjectId] ?? moduleI18n.t("classbook:copy.scheduledTeaching");
              const state =
                page.entry?.status === "signed"
                  ? moduleI18n.t("classbook:copy.signed2")
                  : page.entry
                    ? moduleI18n.t("classbook:copy.draft")
                    : moduleI18n.t("classbook:copy.toRecord");
              return {
                value: page.key,
                label: moduleI18n.t("classbook:copy.label", {
                  value0: time(page.starts),
                  value1: subject,
                  value2: names.teaching_groups?.[groupId] ?? "",
                  value3: state,
                }),
                content: (
                  <span className="journal-lesson-label">
                    <BadgeGroup className="journal-lesson-metadata">
                      <ValueText>{time(page.starts)}</ValueText>
                      <Badge
                        kind="status"
                        tone={page.entry?.status === "signed" ? "success" : "neutral"}
                      >
                        {state}
                      </Badge>
                    </BadgeGroup>
                    <span className="journal-lesson-title">{subject}</span>
                    {names.teaching_groups?.[groupId] && (
                      <ValueText className="journal-lesson-group">
                        {names.teaching_groups[groupId]}
                      </ValueText>
                    )}
                  </span>
                ),
              };
            })}
          />
        )}
      </Panel>
      {(entriesQuery.isLoading || schedule.isLoading) && (
        <LoadingState>{moduleI18n.t("classbook:copy.openingTheClassRegister")}</LoadingState>
      )}
      {entriesQuery.isError && (
        <ErrorState error={entriesQuery.error} onRetry={() => entriesQuery.refetch()} />
      )}
      {schedule.isError && (
        <ErrorState
          title={moduleI18n.t("classbook:copy.couldNotLoadScheduledLessons")}
          error={schedule.error}
          onRetry={() => schedule.refetch()}
        />
      )}
      {!entriesQuery.isLoading &&
        !schedule.isLoading &&
        !entriesQuery.isError &&
        !schedule.isError &&
        !pages.length && (
          <EmptyState title={moduleI18n.t("classbook:copy.thereAreNoLessonsOnThisDay")}>
            {moduleI18n.t("classbook:copy.chooseAnotherDayRegularLessonsComeFrom")}
          </EmptyState>
        )}
      {chosen && (
        <div className="journal-current-lesson">
          <LessonPage
            key={chosen.key}
            entry={chosen.entry}
            lesson={chosen.lesson}
            onDirtyChange={reportDirty}
            names={names}
          />
        </div>
      )}

      {extra && (
        <ReferenceOptionsProvider value={names}>
          <RecordDialog
            title={moduleI18n.t("classbook:copy.teachingOutsideTheTimetable2")}
            fields={getResource("classbook_entries").fields.filter(
              (field) =>
                !field.patchOnly &&
                !["actual_teacher_id", "status", "lesson_occurrence_id"].includes(field.name),
            )}
            onClose={() => setExtra(false)}
            onSave={async (body) => {
              const created = await createLesson({ ...body, actual_teacher_id: user?.id });
              await refresh();
              setExtra(false);
              setGroup("");
              setSelected(created.id, { den: schoolDay(created.starts_at) });
            }}
          />
        </ReferenceOptionsProvider>
      )}
    </section>
  );
}
