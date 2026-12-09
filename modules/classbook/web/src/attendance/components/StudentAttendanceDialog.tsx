import type { AttendanceResolutionBatch, AttendanceReviewRead } from "@bod/api-client/types.gen";

import {
  ButtonLink,
  Checkbox,
  ChoiceGroup,
  DataTable,
  DateText,
  Dialog,
  dateLabel,
  ErrorState,
  FormActions,
  Textarea,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { reviewStatus } from "../attendance-review";
import { useAttendanceResolution } from "../hooks/useAttendanceReview";

export function StudentAttendanceDialog({
  name,
  records,
  onClose,
  busy,
}: {
  name: string;
  records: AttendanceReviewRead[];
  onClose: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation("classbook");
  const model = useAttendanceResolution(records, onClose);
  const {
    selection,
    setSelection,
    reason,
    setReason,
    resolution,
    setResolution,
    chosen,
    mutation,
    close,
    submit,
  } = model;
  const unresolved = records.filter((row) => ["unresolved", "rejected"].includes(row.excuse_state));
  const labels = {
    excused: t("review.markExcused"),
    unexcused: t("review.markUnexcused"),
    unresolved: t("review.markUnresolved"),
  };
  return (
    <Dialog
      open
      title={name}
      description={t("review.studentDescription")}
      size="wide"
      busy={mutation.isPending}
      onClose={close}
    >
      <div className="ui-stack">
        {unresolved.length > 100 && <p>{t("excuses.tooManyHoursDescription")}</p>}
        {!!unresolved.length && (
          <Checkbox
            label={t("review.selectUnresolved")}
            disabled={mutation.isPending || unresolved.length > 100}
            checked={unresolved.every((row) => selection.includes(row.id))}
            onChange={(event) =>
              setSelection(event.target.checked ? unresolved.map((row) => row.id) : [])
            }
          />
        )}
        <ChoiceGroup
          label={t("review.resolution")}
          value={resolution}
          onChange={(value) => setResolution(value as AttendanceResolutionBatch["resolution"])}
          disabled={mutation.isPending}
          options={[
            { value: "excused", label: t("attendance.excused") },
            { value: "unexcused", label: t("attendance.unexcused") },
            { value: "unresolved", label: t("review.reopen") },
          ]}
        />
        <Textarea
          label={t("review.reason")}
          description={t("review.reasonDescription")}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          disabled={mutation.isPending}
          maxLength={10000}
          required
        />
        <DataTable
          label={t("review.hours")}
          rows={records}
          getKey={(row) => row.id}
          columns={[
            {
              key: "lesson",
              label: t("review.lesson"),
              render: (row) => (
                <div className="ui-stack">
                  <Checkbox
                    checked={selection.includes(row.id)}
                    disabled={
                      mutation.isPending ||
                      row.excuse_state === "pending" ||
                      (!selection.includes(row.id) && selection.length >= 100)
                    }
                    label={row.subject_name}
                    onChange={(event) =>
                      setSelection(
                        event.target.checked
                          ? [...selection, row.id]
                          : selection.filter((id) => id !== row.id),
                      )
                    }
                  />
                  <ValueGroup>
                    <ValueText>{dateLabel(row.starts_at, true)}</ValueText>
                    <ValueText>{row.group_name}</ValueText>
                    {row.status !== "absent" && (
                      <ValueText>
                        {t(row.status === "late" ? "attendance.late" : "attendance.early")}
                        {t("attendance.minutes", {
                          count: row.late_minutes ?? row.missed_minutes ?? 0,
                        })}
                      </ValueText>
                    )}
                  </ValueGroup>
                </div>
              ),
            },
            {
              key: "status",
              label: t("review.status"),
              render: (row) => {
                const decidedAt = row.unexcused_at || row.excused_at;
                return (
                  <ValueGroup>
                    <ValueText tone={reviewStatus[row.excuse_state].tone}>
                      {t(reviewStatus[row.excuse_state].key)}
                    </ValueText>
                    {decidedAt && <DateText value={decidedAt} label={t("excuses.decided")} />}
                  </ValueGroup>
                );
              },
            },
            {
              key: "reason",
              label: t("review.reason"),
              render: (row) => <span>{row.excuse_reason || "—"}</span>,
            },
          ]}
          actions={(row) =>
            row.request_id ? (
              <ButtonLink size="sm" href={`/app/classbook?view=decide&request=${row.request_id}`}>
                {t("review.decideRequest")}
              </ButtonLink>
            ) : null
          }
        />
        {mutation.isError && <ErrorState title={t("excuses.saveError")} error={mutation.error} />}
        <FormActions
          status={<ValueText>{t("review.selected", { count: chosen.length })}</ValueText>}
          onCancel={close}
          onSubmit={submit}
          submitLabel={labels[resolution]}
          submitTone={resolution === "unexcused" ? "danger" : undefined}
          disabled={!chosen.length || chosen.length > 100 || !reason.trim() || busy}
          pending={mutation.isPending}
          dirty={!!reason.trim()}
        />
      </div>
    </Dialog>
  );
}
