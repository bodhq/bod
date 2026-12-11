import type { AssessmentRead } from "@bod/api-client";

import {
  addDays,
  Checkbox,
  CommandForm,
  DatePicker,
  DateRangePicker,
  ErrorState,
  Input,
  LoadingState,
  RecordPicker,
  Select,
  Textarea,
  today,
  useRecordOptions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useTeachingContext } from "../teaching/useTeachingContext";
import { useAssessmentActions } from "./api";

export function AssessmentForm({
  assessment,
  onClose,
  onSaved,
}: {
  assessment?: AssessmentRead;
  onClose: () => void;
  onSaved: (assessment: AssessmentRead) => void;
}) {
  const { t } = useTranslation("grading");
  const groups = useRecordOptions("teaching_groups");
  const years = useRecordOptions("school_years");
  const actions = useAssessmentActions();
  const [values, set] = useState({
    title: assessment?.title ?? "",
    group: assessment?.group_id ?? "",
    subject: assessment?.subject_id ?? "",
    kind: assessment?.kind ?? "written",
    from: assessment?.period_from ?? "",
    to: assessment ? addDays(assessment.period_to, -1) : "",
    date: assessment?.graded_on ?? today(),
    weight: String(assessment?.weight ?? 1),
    custom: !!assessment && assessment.scale.join(",") !== "1,2,3,4,5",
    scale: assessment?.scale.join("\n") ?? "1\n2\n3\n4\n5",
  });
  const context = useTeachingContext(values.date);
  const ownCourse = context.choices.data?.find(
    (row) => row.group_id === values.group && row.subject_id === values.subject,
  );
  const yearId = groups.rows.find((row) => row.id === values.group)?.school_year_id;
  const year = years.rows.find((row) => row.id === yearId);
  const from = values.from || String(year?.starts_on ?? "");
  const to = values.to || (year?.ends_on ? addDays(String(year.ends_on), -1) : "");
  const scale = values.custom
    ? values.scale
        .split("\n")
        .map((value) => value.trim())
        .filter(Boolean)
    : ["1", "2", "3", "4", "5"];
  const validScale =
    scale.length > 0 &&
    scale.length <= 20 &&
    new Set(scale).size === scale.length &&
    scale.every((value) => value.length <= 100);
  const validPeriod =
    from &&
    to &&
    from <= values.date &&
    values.date <= to &&
    (!year || (from >= String(year.starts_on) && to < String(year.ends_on)));
  return (
    <CommandForm
      title={assessment ? t("edit") : t("newAssessment")}
      values={values}
      onClose={onClose}
      onSaved={(result) => onSaved(result as AssessmentRead)}
      submitLabel={t("saveAndReview")}
      disabled={
        !values.title.trim() ||
        !values.group ||
        !values.subject ||
        (!assessment && context.teacher && (!ownCourse || context.choices.isFetching)) ||
        !validPeriod ||
        !validScale ||
        !Number.isFinite(Number(values.weight)) ||
        Number(values.weight) <= 0
      }
      onSubmit={() => {
        const body = {
          title: values.title.trim(),
          kind: values.kind,
          period_from: from,
          period_to: addDays(to, 1),
          graded_on: values.date,
          scale,
          scale_values: values.custom
            ? assessment?.scale.join("\n") === values.scale
              ? assessment.scale_values
              : {}
            : { "1": 1, "2": 2, "3": 3, "4": 4, "5": 5 },
          weight: values.weight,
        };
        return assessment
          ? actions.update(assessment.id, { ...body, expected_revision: assessment.revision })
          : actions.create({ ...body, group_id: values.group, subject_id: values.subject });
      }}
    >
      <Input
        label={t("assessmentTitle")}
        value={values.title}
        required
        maxLength={200}
        onChange={(event) => set({ ...values, title: event.target.value })}
      />
      {!assessment &&
        context.teacher &&
        (context.choices.isPending ? (
          <LoadingState />
        ) : context.choices.isError ? (
          <ErrorState error={context.choices.error} onRetry={context.choices.refetch} />
        ) : (
          <Select
            searchable
            label={t("teachingContext")}
            value={ownCourse ? `${ownCourse.group_id}:${ownCourse.subject_id}` : ""}
            onValueChange={(value) => {
              const choice = context.choices.data?.find(
                (row) => `${row.group_id}:${row.subject_id}` === value,
              );
              if (choice) set({ ...values, group: choice.group_id, subject: choice.subject_id });
            }}
          >
            <option value="">{t("chooseGroup")}</option>
            {context.choices.data?.map((row) => (
              <option
                key={`${row.group_id}:${row.subject_id}`}
                value={`${row.group_id}:${row.subject_id}`}
              >
                {row.group_name}
                {", "}
                {row.subject_name}
                {", "}
                {row.school_year_name}
              </option>
            ))}
          </Select>
        ))}
      {!assessment && !context.teacher && (
        <div className="ui-form-grid">
          <RecordPicker
            label={t("group")}
            resource="teaching_groups"
            value={[values.group].filter(Boolean)}
            multiple={false}
            onChange={(ids) => set({ ...values, group: ids[0] ?? "", from: "", to: "" })}
          />
          <RecordPicker
            label={t("subject")}
            resource="subjects"
            value={[values.subject].filter(Boolean)}
            multiple={false}
            onChange={(ids) => set({ ...values, subject: ids[0] ?? "" })}
          />
        </div>
      )}
      <div className="ui-form-grid">
        <Select
          label={t("assessmentKind")}
          value={values.kind}
          onValueChange={(kind) => set({ ...values, kind })}
        >
          {(["written", "oral", "practical", "project", "other"] as const).map((kind) => (
            <option key={kind} value={kind}>
              {t(kind)}
            </option>
          ))}
          {!["written", "oral", "practical", "project", "other"].includes(values.kind) && (
            <option value={values.kind}>{values.kind}</option>
          )}
        </Select>
        <Input
          label={t("weight")}
          type="number"
          min="0.0001"
          max="99999999"
          step="0.0001"
          required
          value={values.weight}
          onChange={(event) => set({ ...values, weight: event.target.value })}
        />
      </div>
      <div className="ui-form-grid">
        <DatePicker
          label={t("gradedOn")}
          value={values.date}
          required
          onChange={(date) => set({ ...values, date })}
        />
        <DateRangePicker
          label={t("period")}
          value={{ from, to }}
          onChange={(period) => set({ ...values, ...period })}
        />
      </div>
      {!!from && !!to && !validPeriod && <p role="alert">{t("dateOutsidePeriod")}</p>}
      <Checkbox
        label={t("customAssessmentScale")}
        checked={values.custom}
        onChange={(event) => set({ ...values, custom: event.target.checked })}
      />
      {values.custom && (
        <Textarea
          label={t("assessmentScale")}
          description={t("customScaleHint")}
          required
          maxLength={2000}
          value={values.scale}
          onChange={(event) => set({ ...values, scale: event.target.value })}
        />
      )}
      {!validScale && <p role="alert">{t("scaleDuplicate")}</p>}
      <p>{t("assessmentNumeric")}</p>
    </CommandForm>
  );
}
