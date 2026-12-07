import {
  Badge,
  BadgeGroup,
  Button,
  ChoiceGroup,
  DayNavigator,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  RecordDialog,
  ReferenceOptionsProvider,
  Select,
  schoolDay,
  shortId,
} from "@bod/core";

import { createLesson } from "../api";
import { useLessonJournal } from "../hooks/useLessonJournal";
import { journalIdentity } from "../journal";
import { LessonPage } from "./LessonPage";

export function LessonJournal({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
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
          title="Den a hodina"
          actions={
            can("classbook.write") ? (
              <Button variant="secondary" onClick={() => setExtra(true)}>
                Mimořádná výuka
              </Button>
            ) : undefined
          }
        />
        <div className="journal-toolbar">
          <DayNavigator week value={day} onChange={(value) => navigate(() => setDay(value))} />
          {groups.length > 1 && (
            <Select
              label="Třída / skupina"
              value={group}
              onValueChange={(value) => {
                navigate(() => setGroup(value));
              }}
            >
              <option value="">Všechny skupiny</option>
              {groups.map((id) => (
                <option key={id} value={id}>
                  {names.teaching_groups?.[id] ?? `Skupina ${shortId(id)}`}
                </option>
              ))}
            </Select>
          )}
          {entriesQuery.isSuccess && !schedule.isLoading && pages.length > 0 && (
            <BadgeGroup aria-label="Stav zápisů dne">
              <Badge tone={pages.length > 0 && completed === pages.length ? "success" : "neutral"}>
                Podepsáno {completed} z {pages.length}
              </Badge>
              {pages.length > completed && <Badge>K dokončení {pages.length - completed}</Badge>}
            </BadgeGroup>
          )}
        </div>
        {chosen && (
          <ChoiceGroup
            label="Hodiny vybraného dne"
            className="journal-lesson-list"
            value={chosen.key}
            onChange={(key) => {
              const page = pages.find((item) => item.key === key);
              if (page) navigate(() => setSelected(journalIdentity(page)));
            }}
            options={pages.map((page) => {
              const groupId = page.entry?.group_id ?? page.lesson?.group_id ?? "";
              const subjectId = page.entry?.subject_id ?? page.lesson?.subject_id ?? "";
              const subject = names.subjects?.[subjectId] ?? "Výuka podle rozvrhu";
              const state =
                page.entry?.status === "signed"
                  ? "Podepsáno"
                  : page.entry
                    ? "Rozepsáno"
                    : "K zápisu";
              return {
                value: page.key,
                label: `${time(page.starts)}, ${subject}, ${names.teaching_groups?.[groupId] ?? ""}, ${state}`,
                content: (
                  <span className="journal-lesson-label">
                    <BadgeGroup className="journal-lesson-metadata">
                      <Badge variant="plain">{time(page.starts)}</Badge>
                      <Badge tone={page.entry?.status === "signed" ? "success" : "neutral"}>
                        {state}
                      </Badge>
                    </BadgeGroup>
                    <span className="journal-lesson-title">{subject}</span>
                    {names.teaching_groups?.[groupId] && (
                      <Badge className="journal-lesson-group" variant="plain">
                        {names.teaching_groups[groupId]}
                      </Badge>
                    )}
                  </span>
                ),
              };
            })}
          />
        )}
      </Panel>
      {(entriesQuery.isLoading || schedule.isLoading) && (
        <LoadingState>Otevírám třídní knihu…</LoadingState>
      )}
      {entriesQuery.isError && (
        <ErrorState error={entriesQuery.error} onRetry={() => entriesQuery.refetch()} />
      )}
      {schedule.isError && (
        <ErrorState
          title="Plánované hodiny se nepodařilo načíst"
          error={schedule.error}
          onRetry={() => schedule.refetch()}
        />
      )}
      {!entriesQuery.isLoading &&
        !schedule.isLoading &&
        !entriesQuery.isError &&
        !schedule.isError &&
        !pages.length && (
          <EmptyState title="Na tento den nejsou žádné hodiny">
            Vyberte jiný den. Pravidelné hodiny se převezmou z publikovaného rozvrhu.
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
            title="Mimořádná výuka"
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
