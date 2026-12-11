import {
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
  useTranslation as useModuleTranslation,
  ValueText,
} from "@bod/core";

import { createLesson } from "./api";
import { JournalLessons } from "./JournalLessons";
import { LessonPage } from "./LessonPage";
import { useLessonJournal } from "./useLessonJournal";

export function LessonJournal({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useModuleTranslation("classbook");
  const model = useLessonJournal({ onDirtyChange });
  const {
    setSelected,
    schoolScope,
    hasOwnLessons,
    setScope,
    loading,
    failed,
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
  } = model;
  return (
    <section className="lesson-journal">
      <Panel as="div" className="ui-stack journal-context">
        <PanelHeader
          title={moduleI18n.t("classbook:copy.dayAndLesson")}
          actions={
            (can("classbook.manage") || can("classbook.write")) && (
              <div className="page-actions">
                {can("classbook.manage") && (hasOwnLessons || !schoolScope) && (
                  <ChoiceGroup
                    label={t("journal.scope")}
                    value={schoolScope ? "school" : "own"}
                    onChange={(value) => navigate(() => setScope(value))}
                    options={[
                      { value: "own", label: t("journal.ownLessons") },
                      { value: "school", label: t("journal.schoolLessons") },
                    ]}
                  />
                )}
                {can("classbook.write") && (
                  <Button variant="secondary" onClick={() => setExtra(true)}>
                    {t("copy.teachingOutsideTheTimetable")}
                  </Button>
                )}
              </div>
            )
          }
        />
        <div className="journal-toolbar">
          <DayNavigator week value={day} onChange={(value) => navigate(() => setDay(value))} />
          {(schoolScope || groups.length > 1) && (
            <Select
              label={moduleI18n.t("classbook:copy.classGroup")}
              searchable
              fieldWidth="standard"
              value={group}
              onValueChange={(value) => {
                navigate(() => setGroup(value));
              }}
            >
              {!schoolScope && <option value="">{t("journal.allOwnGroups")}</option>}
              {groups.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </Select>
          )}
          {!loading && !failed && pages.length > 0 && (
            <BadgeGroup aria-label={moduleI18n.t("classbook:copy.dailyRecordStatus")}>
              <ValueText tone={completed === pages.length ? "success" : "neutral"}>
                {t("journal.progress", { completed, total: pages.length })}
              </ValueText>
              {pages.length > completed && (
                <ValueText>{t("journal.remaining", { count: pages.length - completed })}</ValueText>
              )}
            </BadgeGroup>
          )}
        </div>
        {!loading && !failed && chosen && (
          <div className="journal-lesson-mobile">
            <JournalLessons model={model} compact />
          </div>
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
      {!loading && !failed && chosen && (
        <div className="journal-workbench">
          <JournalLessons model={model} />
          <div className="journal-current-lesson">
            <LessonPage
              key={chosen.key}
              entry={chosen.entry}
              lesson={chosen.lesson}
              onDirtyChange={reportDirty}
              names={names}
            />
          </div>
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
