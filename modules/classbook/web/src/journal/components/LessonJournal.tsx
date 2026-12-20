import {
  Button,
  ChoiceGroup,
  DayNavigator,
  dateLabel,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  personIdFor,
  RecordDialog,
  ReferenceOptionsProvider,
  Select,
  schoolDay,
  useTranslation as useModuleTranslation,
} from "@bod/core";
import { ArrowRight, Plus, SlidersHorizontal } from "lucide-react";
import { useState } from "react";

import { createLesson } from "../api";
import { useLessonJournal } from "../hooks/useLessonJournal";
import { journalIdentity } from "../journal";
import { LessonPage } from "../views/LessonPage";
import { JournalLessons } from "./JournalLessons";

export function LessonJournal({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useModuleTranslation("classbook");
  const model = useLessonJournal({ onDirtyChange });
  const {
    setSelected,
    next,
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
  const [toolsOpen, setToolsOpen] = useState(false);
  const ready = !loading && !failed;
  const hasStatusFilter = ready && (completed > 0 || model.unfinishedOnly) && pages.length > 0;
  const hasGroupFilter = schoolScope || groups.length > 1;
  const showFilters = schoolScope || !!group || model.unfinishedOnly || !chosen;
  const hasTools =
    ready &&
    chosen &&
    (can("classbook.write") ||
      next ||
      (!showFilters && (hasGroupFilter || hasStatusFilter || can("classbook.manage"))));
  return (
    <section className="lesson-journal" aria-label={t("copy.dayAndLesson")}>
      <div className="ui-split journal-workbench">
        <Panel as="div" className="journal-context ui-context-pane">
          <div className="journal-desktop">
            <PanelHeader
              title={t("journal.lessons")}
              description={
                ready && pages.length
                  ? t("journal.progress", { completed, total: pages.length })
                  : undefined
              }
            />
          </div>
          <div className="journal-day">
            <DayNavigator
              compact
              week
              value={day}
              onChange={(value) => navigate(() => setDay(value))}
            />
          </div>
          <div className="journal-mobile journal-quick-select">
            <DayNavigator compact value={day} onChange={(value) => navigate(() => setDay(value))} />
            {hasTools && (
              <NavigationButton
                aria-label={t("journal.tools")}
                title={t("journal.tools")}
                aria-expanded={toolsOpen}
                onClick={() => setToolsOpen(!toolsOpen)}
              >
                <SlidersHorizontal size={18} aria-hidden="true" />
              </NavigationButton>
            )}
          </div>
          <div className="journal-filters" data-open={toolsOpen || showFilters}>
            {can("classbook.manage") && (hasOwnLessons || !schoolScope) && (
              <ChoiceGroup
                variant="filter"
                layout="wrap"
                label={t("journal.scope")}
                value={schoolScope ? "school" : "own"}
                onChange={(value) => navigate(() => setScope(value))}
                options={[
                  { value: "own", label: t("journal.ownLessons") },
                  { value: "school", label: t("journal.schoolLessons") },
                ]}
              />
            )}

            {hasGroupFilter && (
              <Select
                label={t("copy.classGroup")}
                searchable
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

            {hasStatusFilter && (
              <ChoiceGroup
                label={t("copy.dailyRecordStatus")}
                value={model.unfinishedOnly ? "open" : "all"}
                onChange={(value) => navigate(() => model.setLessonFilter(value))}
                variant="filter"
                layout="wrap"
                options={[
                  { value: "all", label: t("journal.all", { count: pages.length }) },
                  {
                    value: "open",
                    label: t("journal.unsigned", { count: pages.length - completed }),
                  },
                ]}
              />
            )}
          </div>
          {ready && chosen && <JournalLessons model={model} />}
          <div className="journal-tools" data-open={toolsOpen || !chosen}>
            {ready && next && (
              <Button
                variant="secondary"
                title={t("journal.nextTitle", {
                  date: dateLabel(next.starts, true),
                  subject: [
                    names.subjects?.[next.entry?.subject_id ?? next.lesson?.subject_id ?? ""] ??
                      t("copy.scheduledTeaching"),
                    names.teaching_groups?.[next.entry?.group_id ?? next.lesson?.group_id ?? ""],
                  ]
                    .filter(Boolean)
                    .join(", "),
                })}
                onClick={() =>
                  navigate(() =>
                    setSelected(journalIdentity(next), {
                      den: schoolDay(next.starts),
                      journalGroup: group,
                    }),
                  )
                }
              >
                <ArrowRight size={17} aria-hidden="true" />
                {t(schoolScope ? "journal.reviewNext" : "journal.next")}
              </Button>
            )}
            {can("classbook.write") && (
              <Button variant="secondary" onClick={() => navigate(() => setExtra(true))}>
                <Plus size={17} aria-hidden="true" />
                {t("copy.teachingOutsideTheTimetable")}
              </Button>
            )}
          </div>
        </Panel>
        <div className="journal-current-lesson">
          {loading && !failed && <LoadingState>{t("copy.openingTheClassRegister")}</LoadingState>}
          {failed && (
            <ErrorState
              title={t(
                entriesQuery.isError
                  ? "copy.classRegisterRecords"
                  : "copy.couldNotLoadScheduledLessons",
              )}
              error={entriesQuery.error ?? schedule.error}
              onRetry={() => {
                if (entriesQuery.isError) void entriesQuery.refetch();
                if (schedule.isError) void schedule.refetch();
              }}
            />
          )}

          {ready && !pages.length && (
            <EmptyState
              title={t("copy.thereAreNoLessonsOnThisDay")}
              description={t("copy.chooseAnotherDayRegularLessonsComeFrom")}
            />
          )}
          {ready && chosen && (
            <LessonPage
              key={chosen.key}
              entry={chosen.entry}
              lesson={chosen.lesson}
              onDirtyChange={reportDirty}
              names={names}
            />
          )}
          {ready && !!pages.length && !chosen && model.unfinishedOnly && (
            <EmptyState
              title={t("journal.done")}
              action={
                <Button variant="secondary" onClick={() => model.setLessonFilter("all")}>
                  {t("journal.all", { count: pages.length })}
                </Button>
              }
            />
          )}
        </div>
      </div>
      {extra && (
        <ReferenceOptionsProvider value={names}>
          <RecordDialog
            title={t("copy.teachingOutsideTheTimetable2")}
            fields={getResource("classbook_entries").fields.filter(
              (field) =>
                !field.patchOnly &&
                !["actual_teacher_id", "status", "lesson_occurrence_id"].includes(field.name),
            )}
            onClose={() => setExtra(false)}
            onSave={async (body) => {
              const created = await createLesson({ ...body, actual_teacher_id: personIdFor(user) });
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
