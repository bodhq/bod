import type { AssessmentRead } from "@bod/api-client";

import { zAssessmentCreate, zAssessmentDraftUpdate, zCreateGrade } from "@bod/api-client/zod.gen";
import {
  addDays,
  Checkbox,
  CommandForm,
  DatePicker,
  DateRangePicker,
  ErrorState,
  FormGrid,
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

import { CoursePicker } from "../../teaching/components/CoursePicker";
import { useTeachingContext } from "../../teaching/hooks/useTeachingContext";
import { useAssessmentActions } from "../api";
import { lastPeriodDay } from "../period";
import {
  formatWeight,
  GradeWeight,
  isStandardScale,
  standardScale,
  standardValues,
  weightValue,
} from "./GradeWeight";

const createScale = zAssessmentCreate.shape.scale.toJSONSchema();
const editScale = zAssessmentDraftUpdate.shape.scale.toJSONSchema();
const kinds = ["written", "oral", "practical", "project", "other"] as const;

export function useAssessmentKind() {
  const { t } = useTranslation("grading");
  return (value: string) => {
    const kind = kinds.find((item) => item === value);
    return kind ? t(kind) : value;
  };
}

// pro upravu hodnoceni, pro nahled pouzij GradeDetail.
export function AssessmentForm({
  assessment,
  initial,
  onClose,
  onSaved,
}: {
  assessment?: AssessmentRead;
  initial?: { group: string; subject: string; date: string; period?: { from: string; to: string } };
  onClose: () => void;
  onSaved: (assessment: AssessmentRead) => void;
}) {
  const { t } = useTranslation("grading");
  const groups = useRecordOptions("teaching_groups");
  const years = useRecordOptions("school_years");
  const actions = useAssessmentActions();
  const [values, set] = useState({
    title: assessment?.title ?? "",
    group: assessment?.group_id ?? initial?.group ?? "",
    subject: assessment?.subject_id ?? initial?.subject ?? "",
    kind: assessment?.kind ?? "written",
    from: assessment?.period_from ?? initial?.period?.from ?? "",
    to: assessment ? lastPeriodDay(assessment) : (initial?.period?.to ?? ""),
    date: assessment?.graded_on ?? initial?.date ?? today(),
    weight: formatWeight(assessment?.weight ?? 1),
    custom:
      !!assessment &&
      (!isStandardScale(assessment.scale) ||
        assessment.scale.some((mark) => assessment.scale_values?.[mark] !== standardValues[mark])),
    scale: (assessment?.scale ?? standardScale).join("\n"),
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
    : standardScale;
  const scaleValues = values.custom
    ? assessment?.scale.join("\n") === scale.join("\n")
      ? assessment.scale_values
      : {}
    : standardValues;
  const schema = (assessment ? zAssessmentDraftUpdate : zAssessmentCreate).shape;
  const scaleBounds = assessment ? editScale : createScale;
  const validScale =
    schema.scale.safeParse(scale).success &&
    new Set(scale).size === scale.length &&
    scale.every((value) => zCreateGrade.shape.value.safeParse(value).success);
  const validPeriod =
    from &&
    to &&
    from <= values.date &&
    values.date <= to &&
    (!year || (from >= String(year.starts_on) && to < String(year.ends_on)));
  return (
    <CommandForm
      presentation="dialog"
      title={assessment ? t("edit") : t("sharedAssessment")}
      values={values}
      onClose={onClose}
      onSaved={(result) => onSaved(result as AssessmentRead)}
      feedback="draft"
      submitLabel={t("saveAndReview")}
      disabled={
        !values.title.trim() ||
        !values.group ||
        !values.subject ||
        (!assessment && context.teacher && (!ownCourse || context.choices.isFetching)) ||
        !validPeriod ||
        !validScale ||
        !weightValue(values.weight)
      }
      onSubmit={() => {
        const body = {
          title: values.title.trim(),
          kind: values.kind,
          period_from: from,
          period_to: addDays(to, 1),
          graded_on: values.date,
          scale,
          scale_values: scaleValues,
          weight: weightValue(values.weight),
        };
        return assessment
          ? actions.update(assessment.id, { ...body, expected_revision: assessment.revision })
          : actions.create({ ...body, group_id: values.group, subject_id: values.subject });
      }}
    >
      <p>{t("assessmentHint")}</p>
      <Input
        label={t("assessmentTitle")}
        value={values.title}
        required
        maxLength={schema.title.maxLength ?? undefined}
        onChange={(event) => set({ ...values, title: event.target.value })}
      />
      {!assessment &&
        context.teacher &&
        (context.choices.isPending ? (
          <LoadingState />
        ) : context.choices.isError ? (
          <ErrorState error={context.choices.error} onRetry={context.choices.refetch} />
        ) : (
          <CoursePicker
            courses={context.choices.data ?? []}
            group={values.group}
            subject={values.subject}
            onChange={(choice) =>
              set({
                ...values,
                group: choice.group_id,
                subject: choice.subject_id,
                from: "",
                to: "",
              })
            }
          />
        ))}
      {!assessment && !context.teacher && (
        <FormGrid>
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
        </FormGrid>
      )}
      <FormGrid>
        <Select
          label={t("assessmentKind")}
          value={values.kind}
          onValueChange={(kind) => set({ ...values, kind })}
        >
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {t(kind)}
            </option>
          ))}
          {!kinds.some((kind) => kind === values.kind) && (
            <option value={values.kind}>{values.kind}</option>
          )}
        </Select>
        <GradeWeight value={values.weight} onChange={(weight) => set({ ...values, weight })} />
      </FormGrid>
      <FormGrid>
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
      </FormGrid>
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
          value={values.scale}
          onChange={(event) => set({ ...values, scale: event.target.value })}
        />
      )}
      {!validScale && (
        <p role="alert">
          {t("scaleDuplicate", {
            min: scaleBounds.minItems ?? 0,
            max: scaleBounds.maxItems ?? "∞",
          })}
        </p>
      )}
      <p>{t(Object.keys(scaleValues).length ? "assessmentNumeric" : "noMappedMarks")}</p>
    </CommandForm>
  );
}
