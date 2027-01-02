import {
  Button,
  dateLabel,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  personIdFor,
  RecordDialog,
  ReferenceOptionsProvider,
  schoolDay,
  useTranslation as useModuleTranslation,
} from "@bod/core";
import { ArrowRight, Plus } from "lucide-react";

import { createLesson } from "../api";
import { useLessonJournal } from "../hooks/useLessonJournal";
import { journalIdentity } from "../journal";
import { LessonPage } from "../views/LessonPage";
import { JournalHeader } from "./JournalHeader";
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
  const ready = !loading && !failed;
  return (
    <section className="lesson-journal" aria-label={t("copy.dayAndLesson")}>
      <div className="ui-split journal-workbench">
        <Panel scrollable="pane" as="div" className="journal-context ui-context-pane" data-sticky>
          <JournalHeader
            day={day}
            onChange={(value) => navigate(() => setDay(value))}
            filters={{
              schoolScope,
              onScope:
                can("classbook.manage") && (hasOwnLessons || !schoolScope)
                  ? (value) => navigate(() => setScope(value))
                  : undefined,
              groups,
              group,
              onGroup: (value) => navigate(() => setGroup(value)),
              unfinishedOnly: model.unfinishedOnly,
              onStatus: (value) => navigate(() => model.setLessonFilter(value)),
              completed: ready ? completed : 0,
              total: ready ? pages.length : 0,
            }}
          />
          {ready && chosen && <JournalLessons model={model} />}
          {ready && next && (
            <NavigationButton
              size="default"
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
            </NavigationButton>
          )}
          {can("classbook.write") && (
            <Button variant="secondary" onClick={() => navigate(() => setExtra(true))}>
              <Plus size={17} aria-hidden="true" />
              {t("copy.teachingOutsideTheTimetable")}
            </Button>
          )}
        </Panel>
        <div className="journal-current-lesson">
          {loading && !failed && (
            <LoadingState layout="detail">{t("copy.openingTheClassRegister")}</LoadingState>
          )}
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
                <NavigationButton size="default" onClick={() => model.setLessonFilter("all")}>
                  {t("journal.all", { count: pages.length })}
                </NavigationButton>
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
