import type { AttendanceResolutionBatch, AttendanceReviewRead } from "@bod/api-client/types.gen";

import {
  Button,
  ButtonLink,
  CancelButton,
  Checkbox,
  ChoiceGroup,
  DataTable,
  DateText,
  DetailSection,
  Dialog,
  DialogActions,
  dateLabel,
  ErrorState,
  FormActions,
  Pagination,
  Textarea,
  usePermissions,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useRef, useState } from "react";

import { reviewStatus } from "../attendance-review";
import { useAttendanceResolution } from "../hooks/useAttendanceResolution";
import { AttendanceDeadline } from "./AttendanceDeadline";
import { AttendanceReminders } from "./AttendanceReminders";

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
  const can = usePermissions();
  const [reminder, setReminder] = useState<string>();
  const model = useAttendanceResolution(records, onClose, busy);
  const {
    selection,
    setSelection,
    reason,
    setReason,
    resolution,
    setResolution,
    chosen,
    dirty,
    invalid,
    mutation,
    close,
    submit,
  } = model;
  const [offset, setOffset] = useState(0);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const displayed = model.records;
  const pageSize = 10;
  const pageOffset = Math.min(
    offset,
    Math.max(0, Math.floor((displayed.length - 1) / pageSize) * pageSize),
  );
  const page = displayed.slice(pageOffset, pageOffset + pageSize);
  const remindFor = page.find(
    (row) =>
      row.id === reminder &&
      row.can_decide &&
      ["unresolved", "rejected"].includes(row.excuse_state),
  );
  const unresolved = displayed.filter(
    (row) => row.can_decide && ["unresolved", "rejected"].includes(row.excuse_state),
  );
  const onlyRequests =
    displayed.length > 0 && displayed.every((row) => row.excuse_state === "pending");
  const labels = {
    excused: t("review.markExcused"),
    unexcused: t("review.markUnexcused"),
    unresolved: t("review.markUnresolved"),
  };
  return (
    <Dialog
      open
      title={name}
      description={t(onlyRequests ? "review.pendingHint" : "review.studentDescription")}
      size="wide"
      busy={model.pending}
      onClose={close}
    >
      <div className="ui-stack" data-compact="true">
        {unresolved.length > 100 && <p>{t("excuses.tooManyHoursDescription")}</p>}
        {unresolved.length > 1 && (
          <Checkbox
            label={t("review.selectUnresolved")}
            disabled={model.locked || unresolved.length > 100}
            checked={unresolved.every((row) => selection.includes(row.id))}
            onChange={(event) =>
              setSelection(event.target.checked ? unresolved.map((row) => row.id) : [])
            }
          />
        )}
        <DataTable
          label={t("review.hours")}
          rows={page}
          getKey={(row) => row.id}
          columns={[
            {
              key: "lesson",
              label: t("review.lesson"),
              render: (row) => (
                <div className="ui-stack" data-compact="true">
                  {!row.can_decide || row.excuse_state === "pending" ? (
                    <strong>{row.subject_name}</strong>
                  ) : (
                    <Checkbox
                      checked={selection.includes(row.id)}
                      disabled={
                        model.locked || (!selection.includes(row.id) && selection.length >= 100)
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
                  )}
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
                  {(row.deadline_at || row.submission_at) && <AttendanceDeadline record={row} />}
                </div>
              ),
            },
            {
              key: "status",
              label: t("review.status"),
              render: (row) => {
                const decidedAt = row.unexcused_at || row.excused_at;
                return (
                  <div className="ui-stack" data-compact="true">
                    <ValueGroup>
                      <ValueText tone={reviewStatus[row.excuse_state].tone}>
                        {t(reviewStatus[row.excuse_state].key)}
                      </ValueText>
                      {decidedAt && <DateText value={decidedAt} label={t("excuses.decided")} />}
                    </ValueGroup>
                    {row.excuse_reason && (
                      <p>{t("review.previousReason", { reason: row.excuse_reason })}</p>
                    )}
                  </div>
                );
              },
            },
          ]}
          actions={(row) =>
            row.can_decide && (
              <div className="ui-stack" data-compact="true">
                {row.request_id && (
                  <ButtonLink
                    size="sm"
                    href={`/app/classbook?view=decide&request=${row.request_id}`}
                  >
                    {t(
                      row.excuse_state === "pending"
                        ? "review.decideRequest"
                        : "review.viewRequest",
                    )}
                  </ButtonLink>
                )}
                {can("attendance.excuse") &&
                  ["unresolved", "rejected"].includes(row.excuse_state) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={model.locked}
                      aria-expanded={remindFor?.id === row.id}
                      onClick={() => setReminder(reminder === row.id ? undefined : row.id)}
                    >
                      {t("deadline.remind")}
                    </Button>
                  )}
              </div>
            )
          }
        />
        {can("attendance.excuse") && remindFor && (
          <AttendanceReminders
            key={remindFor.id}
            record={remindFor}
            student={name}
            locked={model.locked}
          />
        )}
        {displayed.length > pageSize && (
          <Pagination
            offset={pageOffset}
            count={page.length}
            total={displayed.length}
            pageSize={pageSize}
            onChange={setOffset}
          />
        )}
        {model.canDecide && (
          <DetailSection title={t("review.resolution")}>
            <ChoiceGroup
              label={t("review.resolution")}
              value={resolution}
              onChange={(value) => setResolution(value as AttendanceResolutionBatch["resolution"])}
              disabled={model.locked}
              options={[
                { value: "excused", label: t("attendance.excused") },
                { value: "unexcused", label: t("attendance.unexcused") },
                { value: "unresolved", label: t("review.reopen") },
              ]}
            />
            <Textarea
              ref={reasonRef}
              label={t("review.reason")}
              description={t("review.reasonDescription")}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={model.locked}
              maxLength={10000}
              required
            />
            {resolution === "unexcused" && <p>{t("deadline.unexcusedHint")}</p>}
          </DetailSection>
        )}
        {!model.canDecide && !onlyRequests && !model.uncertain && <p>{t("deadline.readOnly")}</p>}
        {invalid && !model.uncertain && (
          <ErrorState
            title={t("excuses.selectionChanged")}
            message={t("review.selectionChanged")}
            action={
              <Button variant="secondary" onClick={() => setSelection([])}>
                {t("excuses.clearHours")}
              </Button>
            }
          />
        )}
        {model.uncertain && <p role="alert">{t("deadline.uncertain")}</p>}
        {model.verification.error && <ErrorState error={model.verification.error} />}
        {mutation.isError && !model.uncertain && (
          <ErrorState title={t("excuses.saveError")} error={mutation.error} />
        )}
        {model.canDecide || model.uncertain ? (
          <FormActions
            status={
              model.canDecide && (
                <ValueText>
                  {t("review.selected", {
                    count: model.uncertain
                      ? (mutation.variables?.records.length ?? 0)
                      : chosen.length,
                  })}
                </ValueText>
              )
            }
            onCancel={close}
            cancelLabel={model.uncertain ? t("copy.close") : undefined}
            onSubmit={() => {
              if (model.uncertain || reason.trim()) submit();
              else {
                reasonRef.current?.scrollIntoView({ block: "center" });
                reasonRef.current?.focus({ preventScroll: true });
              }
            }}
            submitLabel={
              model.uncertain
                ? t("excuseCommand.verify")
                : reason.trim()
                  ? labels[resolution]
                  : t("review.continueDecision")
            }
            submitTone={reason.trim() && resolution === "unexcused" ? "danger" : undefined}
            disabled={
              !model.uncertain && (!chosen.length || chosen.length > 100 || busy || invalid)
            }
            pending={model.pending}
            dirty={dirty && !model.uncertain}
          />
        ) : (
          <DialogActions>
            <CancelButton onClick={close} dirty={dirty}>
              {dirty ? undefined : t("copy.close")}
            </CancelButton>
          </DialogActions>
        )}
      </div>
    </Dialog>
  );
}
