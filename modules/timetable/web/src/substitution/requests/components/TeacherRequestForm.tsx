import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  ChoiceGroup,
  DatePicker,
  Dialog,
  ErrorState,
  FormActions,
  Select,
  Textarea,
  useDiscardChanges,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useEffect } from "react";

import { ScheduleLessonSummary } from "../../../schedule/components/ScheduleLessonSummary";
import { useTeacherRequestForm } from "../hooks/useTeacherRequestForm";

export function TeacherRequestForm({
  lesson,
  onClose,
  onSaved,
  onDirtyChange,
}: {
  lesson: ScheduleLesson;
  onClose: () => void;
  onSaved: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useTranslation("timetable");
  const m = useTeacherRequestForm(lesson, onSaved);
  const close = useDiscardChanges(m.dirty, m.save.isPending, onClose);
  useUnsavedChanges(m.dirty);
  useEffect(() => {
    onDirtyChange?.(m.dirty);
    return () => onDirtyChange?.(false);
  }, [m.dirty, onDirtyChange]);
  return (
    <Dialog
      open
      title={t("requests.new")}
      description={t("requests.approvalHint")}
      onClose={close}
      busy={m.save.isPending}
      size="wide"
    >
      <div className="ui-stack">
        <ScheduleLessonSummary lesson={lesson} />
        <ChoiceGroup
          label={t("requests.kind")}
          value={m.kind}
          onChange={m.setKind}
          disabled={m.save.isPending}
          options={[
            { value: "move", label: t("requests.move") },
            { value: "cancel", label: t("requests.cancelLesson") },
          ]}
        />
        {m.kind === "move" && (
          <div className="ui-form-grid">
            <DatePicker
              label={t("requests.date")}
              required
              value={m.date}
              onChange={m.setDate}
              disabled={m.save.isPending}
            />
            <Select
              label={t("requests.period")}
              value={m.slot}
              onValueChange={m.setSlotId}
              disabled={m.save.isPending || m.bells.isPending}
            >
              <option value="">{t("requests.choosePeriod")}</option>
              {m.slots.map((slot) => (
                <option key={slot.id} value={slot.id}>
                  {t("daily.slotTime", {
                    position: slot.position,
                    from: slot.start_time.slice(0, 5),
                    to: slot.end_time.slice(0, 5),
                  })}
                </option>
              ))}
            </Select>
            {m.bells.isError && <ErrorState error={m.bells.error} onRetry={m.bells.refetch} />}
          </div>
        )}
        <Textarea
          label={t("requests.reason")}
          value={m.reason}
          onChange={(event) => m.setReason(event.target.value)}
          maxLength={10000}
          disabled={m.save.isPending}
        />
        {m.save.isError && <ErrorState error={m.save.error} />}
        <FormActions
          onCancel={close}
          dirty={m.dirty}
          pending={m.save.isPending}
          disabled={!m.valid}
          submitLabel={t("requests.submit")}
          onSubmit={() => m.save.mutate()}
        />
      </div>
    </Dialog>
  );
}
