"use client";

import { RecordDialog } from "@/core/records/components/RecordDialog";
import { shortId } from "@/core/records/format";
import { ReferenceOptionsProvider } from "@/core/records/scope";
import { DayNavigator } from "@/core/time/DayNavigator";
import { schoolDay } from "@/core/time/school";
import { Button } from "@/core/ui/actions/Button";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { Select } from "@/core/ui/forms/Select";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";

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
              <Button variant="outline" onClick={() => setExtra(true)}>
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
              onChange={(event) => {
                const value = event.target.value;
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
          {entriesQuery.isSuccess && !schedule.isLoading && (
            <BadgeGroup aria-label="Stav zápisů dne">
              <Badge tone={pages.length > 0 && completed === pages.length ? "success" : "neutral"}>
                Podepsáno {completed} z {pages.length}
              </Badge>
              {pages.length > completed && <Badge>K dokončení {pages.length - completed}</Badge>}
            </BadgeGroup>
          )}
        </div>
        {chosen && (
          <nav aria-label="Hodiny vybraného dne" className="journal-lesson-list">
            {pages.map((page) => {
              const groupId = page.entry?.group_id ?? page.lesson?.group_id ?? "";
              const subjectId = page.entry?.subject_id ?? page.lesson?.subject_id ?? "";
              const subject = names.subjects?.[subjectId] ?? "Výuka podle rozvrhu";
              const state =
                page.entry?.status === "signed"
                  ? "Podepsáno"
                  : page.entry
                    ? "Rozepsáno"
                    : "K zápisu";
              return (
                <Button
                  key={page.key}
                  variant="choice"
                  aria-description={`Předmět: ${subject}`}
                  aria-pressed={page.key === chosen.key}
                  onClick={() => navigate(() => setSelected(journalIdentity(page)))}
                  className="journal-lesson-choice"
                  contentClassName="journal-lesson-label"
                >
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
                </Button>
              );
            })}
          </nav>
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
