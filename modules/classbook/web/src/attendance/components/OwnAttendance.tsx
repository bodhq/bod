import {
  Badge,
  BadgeGroup,
  Button,
  DisclosureSummary,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  Panel,
  PanelHeader,
  Textarea,
  useTranslation,
} from "@bod/core";

import { useOwnAttendance } from "../hooks/useOwnAttendance";
import { AttendancePeriodFields } from "./AttendancePeriodFields";
import { AttendanceRecordLoading, AttendanceRecordRow } from "./AttendanceRecordRow";

export function OwnAttendance({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
} = {}) {
  const { t } = useTranslation("classbook");
  const attendance = useOwnAttendance(onDirtyChange);
  const {
    can,
    student,
    studentName,
    rangeError,
    query,
    selected,
    setSelected,
    visible,
    eligible,
    chosen,
    reason,
    setReason,
    invalidSelection,
    send,
  } = attendance;
  const canRequest = can("attendance.request");
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("excuses.newTitle")} description={t("excuses.newDescription")} />
      <form
        aria-label={t("excuses.newTitle")}
        className="ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          attendance.submit();
        }}
      >
        <AttendancePeriodFields
          attendance={attendance}
          disabled={send.isPending}
          label={t("excuses.absencePeriod")}
        />
        {rangeError || !student ? null : query.isPending ? (
          <LoadingState
            placeholder={
              <ul
                className="ui-plain-list personal-attendance-list"
                data-selection-enabled={canRequest}
              >
                <AttendanceRecordLoading selectionEnabled={canRequest} />
                <AttendanceRecordLoading selectionEnabled={canRequest} />
              </ul>
            }
          />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : !visible.length ? (
          <EmptyState title={t("excuses.noHours")} description={t("excuses.noHoursDescription")} />
        ) : (
          <>
            <BadgeGroup>
              <Badge kind="count">{t("excuses.hourCount", { count: chosen.length })}</Badge>
              {studentName && <Badge kind="person">{studentName}</Badge>}
            </BadgeGroup>
            <details className="classbook-help">
              <DisclosureSummary tabIndex={0}>{t("excuses.adjustHours")}</DisclosureSummary>
              <p className="attendance-hint">{t("excuses.hoursDescription")}</p>
              <ul
                className="ui-plain-list personal-attendance-list"
                data-selection-enabled={canRequest}
                aria-label={t("excuses.hours")}
              >
                {visible.map((record) => (
                  <AttendanceRecordRow
                    key={record.id}
                    record={record}
                    checked={selected.includes(record.id)}
                    selectionEnabled={canRequest}
                    busy={send.isPending}
                    selectionLimitReached={selected.length >= 100}
                    onCheckedChange={(checked) =>
                      setSelected(
                        checked
                          ? [...selected, record.id]
                          : selected.filter((id) => id !== record.id),
                      )
                    }
                  />
                ))}
              </ul>
              {selected.length !== eligible.length && (
                <Button
                  variant="secondary"
                  disabled={send.isPending}
                  onClick={() => setSelected(eligible.map((record) => record.id))}
                >
                  {t("excuses.restoreHours")}
                </Button>
              )}
            </details>
          </>
        )}
        <Textarea
          label={t("excuses.reason")}
          description={t("excuses.reasonDescription")}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          required
          maxLength={10000}
          disabled={send.isPending}
        />
        {invalidSelection && !send.isPending && (
          <ErrorState
            title={t("excuses.selectionChanged")}
            message={t("excuses.selectionChangedDescription")}
          />
        )}
        {selected.length > 100 && (
          <ErrorState
            title={t("excuses.tooManyHours")}
            message={t("excuses.tooManyHoursDescription")}
          />
        )}
        {send.isError && <ErrorState title={t("excuses.sendError")} error={send.error} />}
        <FormActions
          submitLabel={t("excuses.send")}
          cancelLabel={t(attendance.dirty ? "excuses.discard" : "excuses.back")}
          onCancel={attendance.cancel}
          dirty={attendance.dirty}
          pending={send.isPending}
          disabled={
            !canRequest ||
            !student ||
            !!rangeError ||
            !chosen.length ||
            selected.length > 100 ||
            invalidSelection ||
            query.isFetching ||
            query.isError ||
            !reason.trim()
          }
        />
      </form>
    </Panel>
  );
}
