import type { GradeRead } from "@bod/api-client";
import type { GradePeriod } from "../../teaching/hooks/useTeachingBook";

import { zCreateGrade } from "@bod/api-client/zod.gen";
import {
  addDays,
  Button,
  CancelButton,
  ChoiceGroup,
  DateRangePicker,
  DateText,
  ErrorState,
  Input,
  useDiscardChanges,
  useFormState,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useId, useLayoutEffect, useRef, useState } from "react";

import {
  GradeWeight,
  standardScale,
  standardValues,
  weightValue,
} from "../../assessments/components/GradeWeight";
import { BlockedGrade } from "../../policies/components/GradeExceptions";
import { useGradeActions } from "../api";

// pro zadani hodnoceni, pro cteni pouzij GradeDetail.
export function GradeEntry({
  group,
  subject,
  student,
  name,
  date,
  initialWeight,
  initialMark = "",
  initialPeriod,
  onClose,
  nextStudent,
  onSaved,
  saveLabel,
}: {
  group: string;
  subject: string;
  student: string;
  name: string;
  date: string;
  initialWeight: string;
  initialMark?: string;
  initialPeriod?: GradePeriod;
  onClose: () => void;
  nextStudent?: string;
  onSaved: (advance: boolean, weight: string, period: GradePeriod, grade: GradeRead) => void;
  saveLabel?: string;
}) {
  const { t } = useTranslation("grading");
  const actions = useGradeActions();
  const [value, setValue] = useState(initialMark);
  const [weight, setWeight] = useState(initialWeight);
  const [period, setPeriod] = useState(initialPeriod ?? { from: "", to: "" });
  const [comment, setComment] = useState("");
  const dirty =
    !!value ||
    weight !== initialWeight ||
    !!comment.trim() ||
    period.from !== (initialPeriod?.from ?? "") ||
    period.to !== (initialPeriod?.to ?? "");
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    form.current
      ?.querySelector<HTMLInputElement>(
        'input[type=radio]:checked, input[type=radio][tabindex="0"]',
      )
      ?.focus({ preventScroll: true });
    form.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);
  useFormState(useId(), dirty && !actions.isSuccess, actions.isPending);
  useUnsavedChanges(dirty && !actions.isSuccess);
  const cancel = useDiscardChanges(dirty, actions.isPending, onClose);
  const outside = !!period.from && !!period.to && (date < period.from || date > period.to);
  const invalid =
    !period.from || !period.to || outside || !standardScale.includes(value) || !weightValue(weight);
  const mark = {
    group_id: group,
    subject_id: subject,
    student_id: student,
    graded_on: date,
    period_from: period.from,
    period_to: period.to ? addDays(period.to, 1) : "",
    scale: standardScale,
    scale_values: standardValues,
    weight: weightValue(weight),
    value,
    comment: comment.trim() || null,
  };
  return (
    <form
      className="grading-entry"
      ref={form}
      onKeyDown={(e) => {
        if (actions.isPending || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing)
          return;
        const radio = e.target instanceof HTMLInputElement && e.target.type === "radio";
        if (e.key === "Escape") {
          e.preventDefault();
          cancel();
        } else if (radio && standardScale.includes(e.key)) {
          e.preventDefault();
          setValue(e.key);
          form.current
            ?.querySelector<HTMLInputElement>(`input[type="radio"][value="${e.key}"]`)
            ?.focus();
        } else if (radio && e.key === "Enter") {
          e.preventDefault();
          if (invalid) return;
          const button = form.current?.querySelector<HTMLButtonElement>(
            nextStudent ? 'button[value="next"]' : 'button[type="submit"]',
          );
          if (button) form.current?.requestSubmit(button);
        }
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (actions.isPending || invalid) return;
        const advance = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "next";
        let grade: GradeRead;
        try {
          grade = await actions.create(mark);
        } catch {
          return;
        }
        onSaved(advance, weight, period, grade);
      }}
    >
      <div className="grading-entry-line">
        <div className="grading-identity">
          <strong>{name}</strong>
          <small>
            <DateText value={date} />
          </small>
        </div>
        <ChoiceGroup
          layout="icons"
          label={t("singleMark")}
          showLabel
          optionContext={name}
          value={value}
          onChange={setValue}
          options={standardScale.map((mark) => ({ value: mark, label: mark }))}
          required
          disabled={actions.isPending}
          stretch={false}
        />
        <GradeWeight value={weight} onChange={setWeight} disabled={actions.isPending} />
      </div>
      <div className="grading-entry-context">
        <DateRangePicker
          label={t("period")}
          value={period}
          disabled={actions.isPending}
          onChange={setPeriod}
          reserveErrors={[t("dateOutsidePeriod")]}
          error={outside ? t("dateOutsidePeriod") : undefined}
        />
        <Input
          label={t("comment")}
          value={comment}
          disabled={actions.isPending}
          maxLength={zCreateGrade.shape.comment.unwrap().unwrap().maxLength ?? undefined}
          onChange={(e) => setComment(e.target.value)}
        />
      </div>
      {(!period.from || !period.to) && (
        <small className="grading-caption">{t("entryPeriodHelp")}</small>
      )}
      {actions.isError && (
        <BlockedGrade grade={mark} error={actions.error} attempt={actions.variables?.body} />
      )}
      {actions.isError &&
        (actions.error as { reason?: string }).reason !== "grading_policy_blocked" && (
          <ErrorState error={actions.error} />
        )}
      <div className="page-actions">
        <CancelButton disabled={actions.isPending} onClick={cancel} dirty={dirty} />
        <Button
          type="submit"
          variant={nextStudent ? "secondary" : "primary"}
          isLoading={actions.isPending}
          disabled={invalid}
        >
          {saveLabel ?? t("saveDraft")}
        </Button>
        {nextStudent && (
          <Button
            type="submit"
            value="next"
            disabled={invalid || actions.isPending}
            title={t("nextStudent", { name: nextStudent })}
          >
            {t("saveNext")}
          </Button>
        )}
      </div>
    </form>
  );
}
