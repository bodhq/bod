import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  ChoiceGroup,
  DatePicker,
  ErrorState,
  FormActions,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  Textarea,
  useDiscardChanges,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { ArrowLeft } from "lucide-react";
import { useEffect } from "react";

import { PeriodPicker } from "../../../grid/components/PeriodPicker";
import { requestLimits } from "../api";
import { useTeacherRequestForm } from "../hooks/useTeacherRequestForm";
import { RequestLessonTime } from "./RequestLessonTime";

export function TeacherRequestForm({
  lesson,
  onClose,
  onSaved,
  onStateChange,
}: {
  lesson: ScheduleLesson;
  onClose: () => void;
  onSaved: () => void;
  onStateChange: (state: { dirty: boolean; pending: boolean }) => void;
}) {
  const { t } = useTranslation("timetable");
  const m = useTeacherRequestForm(lesson, onSaved);
  const locked = m.save.isPending || m.uncertain;
  const close = useDiscardChanges(m.dirty, m.save.isPending, onClose);
  useUnsavedChanges(m.dirty);
  useEffect(
    () => onStateChange({ dirty: m.dirty, pending: m.save.isPending }),
    [m.dirty, m.save.isPending, onStateChange],
  );
  return (
    <Panel className="ui-stack" data-compact="true">
      <div className="ui-master-detail-compact">
        <NavigationButton
          data-pane-focus
          size="default"
          disabled={m.save.isPending}
          onClick={close}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {t("requests.back")}
        </NavigationButton>
      </div>
      <PanelHeader title={lesson.subject_name} />
      <RequestLessonTime lesson={lesson} showDate />
      {m.canMove ? (
        <ChoiceGroup
          label={t("requests.kind")}
          value={m.kind}
          onChange={m.setKind}
          disabled={locked}
          options={[
            { value: "move", label: t("requests.move") },
            { value: "cancel", label: t("requests.cancelLesson") },
          ]}
        />
      ) : (
        <p className="panel-description">{t("requests.changedLesson")}</p>
      )}
      {m.canMove && m.kind === "move" && (
        <div className="ui-stack" data-compact="true">
          <DatePicker
            label={t("requests.date")}
            required
            value={m.date}
            onChange={m.setDate}
            disabled={locked}
          />
          {m.bells.isPending ? (
            <LoadingState layout="inline" />
          ) : m.bells.isError ? (
            <ErrorState error={m.bells.error} onRetry={m.bells.refetch} />
          ) : !m.slots.length ? (
            <p role="status">{t("requests.noPeriods")}</p>
          ) : (
            <>
              <PeriodPicker
                slots={m.slots}
                label={t("requests.period")}
                value={m.slot}
                onChange={m.setSlotId}
                disabled={locked}
              />
              <p className="panel-description" role="status">
                {t(m.changedTime ? "requests.approval" : "requests.choosePeriod")}
              </p>
            </>
          )}
        </div>
      )}
      {m.kind === "cancel" && <p className="panel-description">{t("requests.approval")}</p>}
      <Textarea
        rows={2}
        label={t("requests.reason")}
        value={m.reason}
        onChange={(event) => m.setReason(event.target.value)}
        maxLength={requestLimits.reason}
        disabled={locked}
      />
      {m.save.isError &&
        (m.uncertain ? (
          <p role="alert">{t("requests.uncertain")}</p>
        ) : "reason" in m.save.error && m.save.error.reason === "stale_revision" ? (
          <p role="alert">{t("requests.retryRevision")}</p>
        ) : (
          <ErrorState error={m.save.error} />
        ))}
      <FormActions
        onCancel={close}
        dirty={m.dirty}
        pending={m.save.isPending}
        disabled={!m.valid}
        submitLabel={t(
          m.uncertain
            ? "requests.retry"
            : m.kind === "cancel"
              ? "requests.submitCancellation"
              : "requests.submit",
        )}
        onSubmit={() => m.save.mutate()}
      />
    </Panel>
  );
}
