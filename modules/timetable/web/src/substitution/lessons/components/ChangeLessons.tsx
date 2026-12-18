import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { useSubstitution } from "../../hooks/useSubstitution";

import {
  ChoiceGroup,
  CommandForm,
  DatePicker,
  ErrorState,
  LoadingState,
  RecordShareButton,
  Select,
  Textarea,
  useTranslation,
} from "@bod/core";

import { ScheduleLessonSummary } from "../../../schedule/components/ScheduleLessonSummary";
import { useChangeLessons } from "../hooks/useChangeLessons";

export function ChangeLessons({
  lessons,
  model,
  onClose,
}: {
  lessons: ScheduleLesson[];
  model: ReturnType<typeof useSubstitution>;
  onClose: () => void;
}) {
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
    submit,
    slotLabel,
  } = useChangeLessons({ lessons, model, onClose });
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
      disabled={!valid || (modified && (!previous.isSuccess || previous.isFetching))}
      submitLabel={t("commands.preview")}
      onClose={onClose}
      onSubmit={submit}
    >
      {first && lessons.length === 1 && (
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
          { value: "modified", label: t("view.changeLesson") },
          { value: "cancelled", label: t("requests.cancelLesson") },
        ]}
      />
      {modified && previous.isError && (
        <ErrorState error={previous.error} onRetry={previous.refetch} />
      )}
      {!cancel && (
        <>
          {(years.isPending || options.isFetching || bells.isFetching) && (
            <LoadingState layout="inline">{t("review.loading")}</LoadingState>
          )}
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
          <div className="ui-form-grid">
            <Select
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
            {sameVersion && (
              <Select
                label={t("copy.replacementPeriod")}
                value={values.slot}
                onValueChange={change("slot")}
                disabled={!slots.length}
              >
                <option value="">{t("substitute.keep")}</option>
                {slots.map((row) => (
                  <option key={row.id} value={row.id}>
                    {slotLabel(row)}
                  </option>
                ))}
              </Select>
            )}
          </div>
          {!sameVersion && <p>{t("substitute.mixedBells")}</p>}
        </>
      )}
      <Textarea
        label={t("copy.note")}
        value={values.note}
        onChange={(event) => change("note")(event.target.value)}
      />
    </CommandForm>
  );
}
