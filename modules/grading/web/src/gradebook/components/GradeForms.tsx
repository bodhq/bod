import type { GradeRead } from "@bod/api-client";
import type { GradePeriod } from "../../teaching/hooks/useTeachingBook";

import { zCreateGrade, zGradeCorrection, zWithdrawGrade } from "@bod/api-client/zod.gen";
import {
  addDays,
  Button,
  Checkbox,
  ChoiceGroup,
  CommandForm,
  DatePicker,
  DateRangePicker,
  DateText,
  DetailHeader,
  DetailSection,
  ErrorState,
  FormGrid,
  LoadingState,
  RecordPicker,
  Select,
  Textarea,
  today,
  useRecordOptions,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { groupMembers } from "@bod/school";
import { useEffect, useRef, useState } from "react";

import {
  formatWeight,
  GradeWeight,
  isStandardScale,
  standardScale,
  standardValues,
  weightValue,
} from "../../assessments/components/GradeWeight";
import { lastPeriodDay } from "../../assessments/period";
import { BlockedGrade } from "../../policies/components/GradeExceptions";
import { CoursePicker } from "../../teaching/components/CoursePicker";
import { useTeachingContext } from "../../teaching/hooks/useTeachingContext";
import { useGradeActions } from "../api";

export function GradeForm({
  onClose,
  initialGroup = "",
  initialSubject = "",
  initialStudent = "",
  initialDate = today(),
  initialPeriod,
}: {
  onClose: () => void;
  initialGroup?: string;
  initialSubject?: string;
  initialStudent?: string;
  initialDate?: string;
  initialPeriod?: GradePeriod;
}) {
  const { t } = useTranslation("grading");
  const actions = useGradeActions();
  const memberships = useRecordOptions("teaching_group_memberships");
  const groups = useRecordOptions("teaching_groups");
  const enrollments = useRecordOptions("class_enrollments");
  const years = useRecordOptions("school_years");
  const [customScale, setCustomScale] = useState(false);
  const [changeContext, setChangeContext] = useState(!initialGroup || !initialSubject);
  const subjects = useRecordOptions("subjects");
  const [v, set] = useState({
    group_id: initialGroup,
    student_id: initialStudent,
    subject_id: initialSubject,
    period_from: initialPeriod?.from ?? "",
    period_to: initialPeriod?.to ?? "",
    graded_on: initialDate,
    scale: standardScale.join("\n"),
    weight: "1",
    value: "",
    comment: "",
  });
  const context = useTeachingContext(v.graded_on);
  const own = context.teacher && context.choices.allowed;
  const course = context.choices.data?.find(
    (row) => row.group_id === v.group_id && row.subject_id === v.subject_id,
  );
  const initializedGroup = useRef("");
  useEffect(() => {
    const group = groups.rows.find((row) => row.id === v.group_id);
    const year = years.rows.find((row) => row.id === group?.school_year_id);
    if (!year || initializedGroup.current === v.group_id) return;
    initializedGroup.current = v.group_id;
    set((previous) =>
      previous.period_from
        ? previous
        : {
            ...previous,
            period_from: String(year.starts_on),
            period_to: addDays(String(year.ends_on), -1),
          },
    );
  }, [groups.rows, years.rows, v.group_id]);
  const scale = v.scale
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const ready = own
    ? !!course && !context.choices.isFetching
    : memberships.isSuccess && enrollments.isSuccess && memberships.allowed;
  const studentIds = own
    ? new Set(course?.students.map((s) => s.id))
    : new Set(
        groupMembers(v.group_id, {
          groups: groups.rows,
          memberships: memberships.rows,
          enrollments: enrollments.rows,
          from: v.graded_on,
          to: addDays(v.graded_on, 1),
          membershipAvailable: memberships.isSuccess && enrollments.isSuccess,
        }).map((row) => row.student_id),
      );
  const mark = {
    ...v,
    period_to: v.period_to ? addDays(v.period_to, 1) : "",
    scale,
    scale_values: customScale ? {} : standardValues,
    weight: weightValue(v.weight),
    comment: v.comment || null,
  };
  return (
    <CommandForm
      presentation="dialog"
      title={t("newGrade")}
      feedback="draft"
      submitLabel={t("saveDraft")}
      values={v}
      onClose={onClose}
      disabled={
        !v.group_id ||
        !v.student_id ||
        !v.subject_id ||
        !v.period_from ||
        !v.period_to ||
        !v.value ||
        !v.graded_on ||
        !scale.includes(v.value) ||
        !weightValue(v.weight) ||
        !studentIds.has(v.student_id) ||
        !ready ||
        v.period_from > v.period_to ||
        new Set(scale).size !== scale.length ||
        !zCreateGrade.shape.scale.safeParse(scale).success ||
        !scale.every((mark) => zCreateGrade.shape.value.safeParse(mark).success) ||
        v.graded_on < v.period_from ||
        v.graded_on > v.period_to
      }
      onSubmit={() => actions.create(mark)}
    >
      <DetailSection title={t("teachingContext")}>
        {own ? (
          context.choices.isPending ? (
            <LoadingState />
          ) : context.choices.isError ? (
            <ErrorState error={context.choices.error} onRetry={context.choices.refetch} />
          ) : (
            <CoursePicker
              courses={context.choices.data}
              group={v.group_id}
              subject={v.subject_id}
              onChange={(choice) =>
                set({
                  ...v,
                  group_id: choice.group_id,
                  subject_id: choice.subject_id,
                  student_id: "",
                  period_from: "",
                  period_to: "",
                })
              }
            />
          )
        ) : !changeContext ? (
          <>
            <ValueGroup>
              <strong>
                {String(
                  groups.rows.find((row) => row.id === v.group_id)?.name ?? t("unknownGroup"),
                )}
              </strong>
              <span>
                {String(
                  subjects.rows.find((row) => row.id === v.subject_id)?.name ?? t("unknownSubject"),
                )}
              </span>
            </ValueGroup>
            <div className="page-actions">
              <Button variant="secondary" onClick={() => setChangeContext(true)}>
                {t("changeTeaching")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <RecordPicker
              resource="teaching_groups"
              label={t("group")}
              value={[v.group_id]}
              onChange={(ids) => {
                const group = groups.rows.find((row) => row.id === ids[0]);
                const year = years.rows.find((row) => row.id === group?.school_year_id);
                set({
                  ...v,
                  group_id: ids[0] ?? "",
                  student_id: "",
                  ...(year
                    ? {
                        period_from: String(year.starts_on),
                        period_to: addDays(String(year.ends_on), -1),
                      }
                    : { period_from: "", period_to: "" }),
                });
              }}
            />
            <RecordPicker
              resource="subjects"
              label={t("subject")}
              value={[v.subject_id]}
              onChange={(ids) => set({ ...v, subject_id: ids[0] ?? "" })}
            />
          </>
        )}
      </DetailSection>
      <FormGrid>
        {own ? (
          <Select
            label={t("student")}
            value={studentIds.has(v.student_id) ? v.student_id : ""}
            disabled={!course}
            searchable
            required
            onValueChange={(student_id) => set({ ...v, student_id })}
          >
            <option value="">{t("chooseStudent")}</option>
            {course?.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        ) : (
          <RecordPicker
            resource="users"
            referenceKey="person_id"
            label={t("student")}
            value={[v.student_id]}
            onChange={(ids) => set({ ...v, student_id: ids[0] ?? "" })}
            filter={(row) => studentIds.has(row.id)}
          />
        )}
        <DateRangePicker
          label={t("period")}
          value={{ from: v.period_from, to: v.period_to }}
          onChange={({ from, to }) => set({ ...v, period_from: from, period_to: to })}
          error={
            v.period_from && v.period_to && v.period_from > v.period_to
              ? t("invalidPeriod")
              : undefined
          }
        />
        <DatePicker
          label={t("gradedOn")}
          value={v.graded_on}
          onChange={(graded_on) => set({ ...v, graded_on })}
          min={v.period_from || undefined}
          max={v.period_to || undefined}
          error={
            v.graded_on &&
            v.period_from &&
            v.period_to &&
            (v.graded_on < v.period_from || v.graded_on > v.period_to)
              ? t("dateOutsidePeriod")
              : undefined
          }
          required
        />
      </FormGrid>
      {!!v.student_id && ready && !studentIds.has(v.student_id) && (
        <p role="alert">{t("studentOutsideGroup")}</p>
      )}
      <GradeWeight value={v.weight} onChange={(weight) => set({ ...v, weight })} />
      {!customScale ? (
        <ChoiceGroup
          layout="icons"
          label={t("value")}
          stretch={false}
          value={v.value}
          onChange={(value) => set({ ...v, value })}
          options={scale.map((value) => ({ value, label: value }))}
          required
        />
      ) : (
        <>
          <Textarea
            label={t("scale")}
            description={t("scaleHint")}
            value={v.scale}
            onChange={(e) => set({ ...v, scale: e.target.value, value: "" })}
            required
          />
          <Select
            label={t("value")}
            value={v.value}
            onValueChange={(value) => set({ ...v, value })}
            required
          >
            <option value="">{t("value")}</option>
            {scale.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </>
      )}
      <div className="page-actions">
        {!customScale && (
          <Button variant="secondary" onClick={() => setCustomScale(true)}>
            {t("customScale")}
          </Button>
        )}
        {customScale && (
          <Button
            variant="secondary"
            onClick={() => {
              setCustomScale(false);
              set({ ...v, scale: standardScale.join("\n"), value: "" });
            }}
          >
            {t("standardScale")}
          </Button>
        )}
      </div>
      <Textarea
        label={t("comment")}
        maxLength={zCreateGrade.shape.comment.unwrap().unwrap().maxLength ?? undefined}
        value={v.comment}
        onChange={(e) => set({ ...v, comment: e.target.value })}
      />
      {actions.isError && (
        <BlockedGrade grade={mark} error={actions.error} attempt={actions.variables?.body} />
      )}
    </CommandForm>
  );
}

export function GradeChangeForm({
  grade,
  mode,
  onClose,
}: {
  grade: GradeRead;
  mode: "correct" | "withdraw";
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const actions = useGradeActions();
  const linked = !!grade.assessment_id;
  const canMap =
    !linked && !Object.keys(grade.scale_values ?? {}).length && isStandardScale(grade.scale);
  const [v, set] = useState({
    value: grade.value,
    weight: formatWeight(grade.weight),
    includeNumeric: false,
    reason: "",
    comment: grade.comment ?? "",
    graded_on: grade.graded_on,
  });
  const weight = weightValue(v.weight);
  return (
    <CommandForm
      presentation="dialog"
      title={mode === "withdraw" ? t("withdraw") : t("edit")}
      feedback={mode === "withdraw" ? "withdrawn" : "saved"}
      submitLabel={mode === "withdraw" ? t("withdraw") : t("saveCorrection")}
      submitTone={mode === "withdraw" ? "danger" : undefined}
      values={v}
      onClose={onClose}
      disabled={
        !v.reason.trim() ||
        (mode === "correct" &&
          (!v.graded_on ||
            !weight ||
            v.graded_on < grade.period_from ||
            v.graded_on >= grade.period_to ||
            !grade.scale.includes(v.value)))
      }
      onSubmit={() =>
        mode === "withdraw"
          ? actions.withdraw(grade.id, { reason: v.reason, expected_revision: grade.revision })
          : actions.correct(grade.id, {
              value: v.value,
              comment: v.comment,
              reason: v.reason,
              expected_revision: grade.revision,
              ...(!linked && { graded_on: v.graded_on, weight }),
              ...(canMap && v.includeNumeric && { scale_values: standardValues }),
            })
      }
    >
      <DetailHeader
        title={grade.student_name ?? t("student")}
        metadata={
          <>
            <ValueText kind="subject">
              {grade.assessment_title ?? grade.subject_name ?? t("subject")}
            </ValueText>
            <ValueText>{t("gradeValue", { value: grade.value })}</ValueText>
            <DateText value={grade.graded_on} />
          </>
        }
      />
      {mode === "correct" && (
        <>
          {isStandardScale(grade.scale) ? (
            <ChoiceGroup
              layout="icons"
              label={t("singleMark")}
              showLabel
              value={v.value}
              onChange={(value) => set({ ...v, value })}
              options={grade.scale.map((value) => ({ value, label: value }))}
              stretch={false}
            />
          ) : (
            <Select
              label={t("value")}
              value={v.value}
              onValueChange={(value) => set({ ...v, value })}
            >
              {grade.scale.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          )}
          <FormGrid>
            <DatePicker
              label={t("gradedOn")}
              value={v.graded_on}
              disabled={linked}
              onChange={(graded_on) => set({ ...v, graded_on })}
              min={grade.period_from}
              max={lastPeriodDay(grade)}
              error={
                v.graded_on && (v.graded_on < grade.period_from || v.graded_on >= grade.period_to)
                  ? t("dateOutsidePeriod")
                  : undefined
              }
              required
            />
            <GradeWeight
              value={v.weight}
              disabled={linked}
              onChange={(weight) => set({ ...v, weight })}
            />
          </FormGrid>
          {linked && <p>{t("fixedWeight")}</p>}
          {!linked && weight && Number(weight) !== Number(grade.weight) && (
            <ValueText tone="warning" role="status">
              {t("weightCorrection", {
                before: formatWeight(grade.weight),
                after: formatWeight(weight),
              })}
            </ValueText>
          )}
          {grade.scale_values?.[v.value] == null && !v.includeNumeric && (
            <p>{t("noNumericValue")}</p>
          )}
          {canMap && (
            <Checkbox
              label={t("includeNumeric")}
              checked={v.includeNumeric}
              onChange={(event) => set({ ...v, includeNumeric: event.target.checked })}
            />
          )}
          <Textarea
            label={t("comment")}
            maxLength={zGradeCorrection.shape.comment.unwrap().unwrap().maxLength ?? undefined}
            value={v.comment}
            onChange={(e) => set({ ...v, comment: e.target.value })}
          />
        </>
      )}
      <Textarea
        label={t("reason")}
        value={v.reason}
        onChange={(e) => set({ ...v, reason: e.target.value })}
        required
        maxLength={
          (mode === "withdraw" ? zWithdrawGrade : zGradeCorrection).shape.reason.maxLength ??
          undefined
        }
      />
    </CommandForm>
  );
}
