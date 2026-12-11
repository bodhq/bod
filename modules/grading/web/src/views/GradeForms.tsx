import type { GradeRead } from "@bod/api-client";

import {
  addDays,
  Button,
  ChoiceGroup,
  CommandForm,
  DatePicker,
  DateRangePicker,
  DetailSection,
  RecordPicker,
  Select,
  Textarea,
  today,
  useRecordOptions,
  useTranslation,
  ValueGroup,
} from "@bod/core";
import { groupMembers } from "@bod/school";
import { useEffect, useRef, useState } from "react";

import { useGradeActions } from "../api";
export function GradeForm({
  onClose,
  initialGroup = "",
  initialSubject = "",
  initialStudent = "",
}: {
  onClose: () => void;
  initialGroup?: string;
  initialSubject?: string;
  initialStudent?: string;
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
    period_from: "",
    period_to: "",
    graded_on: today(),
    scale: "1\n2\n3\n4\n5",
    value: "",
    comment: "",
  });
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
  const studentIds = new Set(
    groupMembers(v.group_id, {
      groups: groups.rows,
      memberships: memberships.rows,
      enrollments: enrollments.rows,
      from: v.graded_on,
      to: addDays(v.graded_on, 1),
      membershipAvailable: memberships.isSuccess && enrollments.isSuccess,
    }).map((row) => row.student_id),
  );
  return (
    <CommandForm
      title={t("newGrade")}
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
        !studentIds.has(v.student_id) ||
        !memberships.isSuccess ||
        !enrollments.isSuccess ||
        v.period_from > v.period_to ||
        new Set(scale).size !== scale.length ||
        scale.length > 20 ||
        v.graded_on < v.period_from ||
        v.graded_on > v.period_to ||
        !memberships.allowed
      }
      onSubmit={() =>
        actions.create({
          ...v,
          period_to: addDays(v.period_to, 1),
          scale,
          comment: v.comment || null,
        })
      }
    >
      <DetailSection title={t("teachingContext")}>
        {!changeContext ? (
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
      <div className="ui-form-grid">
        <RecordPicker
          resource="users"
          label={t("student")}
          value={[v.student_id]}
          onChange={(ids) => set({ ...v, student_id: ids[0] ?? "" })}
          filter={(row) => studentIds.has(row.id)}
        />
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
      </div>
      {!!v.student_id &&
        memberships.isSuccess &&
        enrollments.isSuccess &&
        !studentIds.has(v.student_id) && <p role="alert">{t("studentOutsideGroup")}</p>}
      {!customScale ? (
        <ChoiceGroup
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
              set({ ...v, scale: "1\n2\n3\n4\n5", value: "" });
            }}
          >
            {t("standardScale")}
          </Button>
        )}
      </div>
      <Textarea
        label={t("comment")}
        maxLength={10000}
        value={v.comment}
        onChange={(e) => set({ ...v, comment: e.target.value })}
      />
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
  const [v, set] = useState({
    value: grade.value,
    reason: "",
    comment: grade.comment ?? "",
    graded_on: grade.graded_on,
  });
  return (
    <CommandForm
      title={mode === "withdraw" ? t("withdraw") : t("edit")}
      submitLabel={mode === "withdraw" ? t("withdraw") : t("saveCorrection")}
      submitTone={mode === "withdraw" ? "danger" : undefined}
      values={v}
      onClose={onClose}
      disabled={
        !v.reason.trim() ||
        (mode === "correct" &&
          (!v.graded_on ||
            v.graded_on < grade.period_from ||
            v.graded_on >= grade.period_to ||
            !grade.scale.includes(v.value)))
      }
      onSubmit={() =>
        mode === "withdraw"
          ? actions.withdraw(grade.id, { reason: v.reason, expected_revision: grade.revision })
          : actions.correct(grade.id, { ...v, expected_revision: grade.revision })
      }
    >
      {mode === "correct" && (
        <>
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
          <DatePicker
            label={t("gradedOn")}
            value={v.graded_on}
            onChange={(graded_on) => set({ ...v, graded_on })}
            min={grade.period_from}
            max={addDays(grade.period_to, -1)}
            error={
              v.graded_on && (v.graded_on < grade.period_from || v.graded_on >= grade.period_to)
                ? t("dateOutsidePeriod")
                : undefined
            }
            required
          />
          <Textarea
            label={t("comment")}
            maxLength={10000}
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
        maxLength={10000}
      />
    </CommandForm>
  );
}
