import {
  Checkbox,
  ChoiceGroup,
  CommandForm,
  DatePicker,
  DisclosureSummary,
  dateLabel,
  ErrorState,
  LoadingState,
  NavigationButton,
  RecordShareButton,
  Select,
  Textarea,
  timeLabel,
  useTranslation,
} from "@bod/core";

import { PeriodPicker } from "../../../grid/components/PeriodPicker";
import { ScheduleLessonSummary } from "../../../schedule/components/ScheduleLessonSummary";
import { type ChangeLessonsOptions, useChangeLessons } from "../hooks/useChangeLessons";
import { substitutionLessonKey } from "../model";

function lessonLabel(lesson: ChangeLessonsOptions["lessons"][number]) {
  return [
    lesson.subject_name,
    lesson.group_name,
    `${dateLabel(lesson.starts_at)}, ${timeLabel(lesson.starts_at)}–${timeLabel(lesson.ends_at)}`,
    lesson.teacher_name,
    lesson.room_code ?? lesson.room_name,
  ]
    .filter(Boolean)
    .join(", ");
}

export function ChangeLessons(props: ChangeLessonsOptions) {
  const { lessons, onClose } = props;
  const { t } = useTranslation("timetable");
  const {
    first,
    sameVersion,
    values,
    change,
    cancel,
    years,
    options,
    bells,
    slots,
    modified,
    previous,
    teachers,
    rooms,
    valid,
    conflicts,
    notes,
    needsConfirmation,
    confirmed,
    setConfirmed,
    loading,
    unavailable,
    clearUnavailable,
    submit,
  } = useChangeLessons(props);
  const published =
    modified && first?.lesson_occurrence_id && lessons.length === 1
      ? previous.data?.find((row) => row.lesson_occurrence_id === first.lesson_occurrence_id)
      : undefined;
  return (
    <CommandForm
      presentation="dialog"
      title={
        lessons.length > 1
          ? t("substitute.changeSelected", { count: lessons.length })
          : t("view.changeLesson")
      }
      values={values}
      hasPendingChanges={!!props.initial}
      disabled={!valid || (modified && (!previous.isSuccess || previous.isFetching))}
      submitLabel={t("commands.preview")}
      onClose={onClose}
      onSubmit={submit}
    >
      {props.original && (
        <div className="ui-stack">
          <strong role="status">{t("substitute.updated")}</strong>
          {lessons.map((lesson, index) => {
            const before = props.original?.[index];
            const id = lesson.lesson_occurrence_id ?? "";
            const oldNote = props.originalNotes?.[id];
            const currentNote = notes[id];
            const current = lessonLabel(lesson);
            return (
              <div key={substitutionLessonKey(lesson)}>
                {conflicts[index] && <strong>{t("substitute.conflict")}</strong>}
                {before &&
                  (lessonLabel(before) !== current || (oldNote ?? "") !== (currentNote ?? "")) && (
                    <p>
                      <strong>{t("substitute.original")}</strong> {lessonLabel(before)}
                      {oldNote && (
                        <>
                          <br />
                          {t("copy.note")}
                          {": "}
                          {oldNote}
                        </>
                      )}
                    </p>
                  )}
                <p>
                  <strong>{t("substitute.current")}</strong> {current}
                  {currentNote && (
                    <>
                      <br />
                      {t("copy.note")}
                      {": "}
                      {currentNote}
                    </>
                  )}
                </p>
              </div>
            );
          })}
        </div>
      )}
      {!props.original && lessons.length > 1 && (
        <details open={lessons.length <= 3}>
          <DisclosureSummary>
            {t("substitute.batchScope", { count: lessons.length })}
          </DisclosureSummary>
          <ul className="ui-stack" data-compact="true">
            {lessons.map((lesson) => (
              <li key={substitutionLessonKey(lesson)}>{lessonLabel(lesson)}</li>
            ))}
          </ul>
        </details>
      )}
      {!props.original && first && lessons.length === 1 && (
        <>
          <strong>{first.subject_name}</strong>
          <ScheduleLessonSummary lesson={first} />
          {published?.id && !previous.isFetching && !valid && (
            <RecordShareButton
              sourceType="lesson_changes"
              sourceId={String(published.id)}
              title={String(first.subject_name ?? t("view.changeLesson"))}
            />
          )}
        </>
      )}
      <ChoiceGroup
        label={t("copy.change")}
        value={values.kind}
        onChange={change("kind")}
        options={[
          {
            value: "modified",
            label: t(lessons.length > 1 ? "substitute.modifyAll" : "view.changeLesson"),
          },
          {
            value: "cancelled",
            label: t(lessons.length > 1 ? "substitute.cancelAll" : "requests.cancelLesson"),
          },
        ]}
      />
      {modified && previous.isError && (
        <ErrorState error={previous.error} onRetry={previous.refetch} />
      )}
      {!cancel && (
        <>
          {loading && <LoadingState layout="inline">{t("review.loading")}</LoadingState>}
          {[years, options, bells].map(
            (query) =>
              query.isError && (
                <ErrorState
                  key={query.errorUpdatedAt}
                  error={query.error}
                  onRetry={() => void query.refetch()}
                />
              ),
          )}
          {unavailable && (
            <div role="alert">
              <p>{t("substitute.unavailable")}</p>
              <NavigationButton size="default" onClick={clearUnavailable}>
                {t("substitute.clearUnavailable")}
              </NavigationButton>
            </div>
          )}
          <div className="ui-form-grid">
            <Select
              searchable
              label={t("copy.replacementTeacher")}
              value={values.teacher}
              onValueChange={change("teacher")}
              disabled={!teachers.length}
            >
              <option value="">{t("substitute.keep")}</option>
              {teachers.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </Select>
            <Select
              searchable
              label={t("copy.replacementRoom")}
              value={values.room}
              onValueChange={change("room")}
            >
              <option value="">{t("substitute.keep")}</option>
              <option value="none">{t("daily.roomRemoved")}</option>
              {rooms.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.code}
                </option>
              ))}
            </Select>
            <DatePicker
              label={t("copy.replacementDate")}
              value={values.date}
              onChange={change("date")}
            />
          </div>
          {sameVersion && slots.length > 0 && (
            <PeriodPicker
              slots={slots}
              label={t("copy.replacementPeriod")}
              value={values.slot}
              onChange={change("slot")}
              keepLabel={t("substitute.keep")}
            />
          )}
          {sameVersion && bells.isSuccess && !slots.length && <p>{t("requests.noPeriods")}</p>}
          {!sameVersion && <p>{t("substitute.mixedBells")}</p>}
        </>
      )}
      <Textarea
        label={t("copy.note")}
        value={values.note}
        onChange={(event) => change("note")(event.target.value)}
      />
      {needsConfirmation && (
        <Checkbox
          label={t("substitute.confirmConflict")}
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
      )}
    </CommandForm>
  );
}
