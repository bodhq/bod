import {
  Button,
  CancelButton,
  DisclosureSummary,
  dateLabel,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  Panel,
  PanelHeader,
  Textarea,
  timeLabel,
  useTranslation,
  ValueGroup,
  ValueText,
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
    uncertain,
    locked,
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
          disabled={locked}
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
        ) : attendance.suggest && attendance.recent.isPending ? (
          <LoadingState />
        ) : attendance.suggest && attendance.recent.isError ? (
          <ErrorState error={attendance.recent.error} onRetry={() => attendance.recent.refetch()} />
        ) : !visible.length && attendance.availableDays.length ? (
          <div className="ui-stack" data-compact="true">
            <h3 className="font-semibold">{t("excuses.availableDays")}</h3>
            <div className="page-actions">
              {attendance.availableDays.map(([date, count]) => (
                <Button
                  key={date}
                  variant="secondary"
                  disabled={locked}
                  onClick={() => attendance.setPeriod({ from: date, to: date })}
                >
                  {t("excuses.dayChoice", { date: dateLabel(date), count })}
                </Button>
              ))}
            </div>
          </div>
        ) : !visible.length ? (
          <EmptyState title={t("excuses.noHours")} description={t("excuses.noHoursDescription")} />
        ) : (
          <>
            <ValueGroup>
              <ValueText>{t("excuses.hourCount", { count: chosen.length })}</ValueText>
              {studentName && <ValueText>{studentName}</ValueText>}
            </ValueGroup>
            {chosen.length > 0 && chosen.length <= 3 && (
              <ul className="ui-stack" data-compact="true">
                {chosen.map((row) => (
                  <li key={row.id}>
                    <div>
                      <strong>{row.subject_name}</strong>
                    </div>
                    <ValueGroup>
                      {row.starts_at && (
                        <ValueText>
                          {attendance.period.from !== attendance.period.to &&
                            `${dateLabel(row.starts_at)} `}
                          {timeLabel(row.starts_at)}
                          {row.ends_at && `–${timeLabel(row.ends_at)}`}
                        </ValueText>
                      )}
                      {row.absence_minutes != null && (
                        <ValueText>
                          {t("summary.minutes", { count: row.absence_minutes })}
                        </ValueText>
                      )}
                    </ValueGroup>
                  </li>
                ))}
              </ul>
            )}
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
                    busy={locked}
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
                  disabled={locked}
                  onClick={() => setSelected(eligible.map((record) => record.id))}
                >
                  {t("excuses.restoreHours")}
                </Button>
              )}
            </details>
          </>
        )}
        {(!!visible.length || !!reason || uncertain) && (
          <Textarea
            label={t("excuses.reason")}
            description={t("excuses.reasonDescription")}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
            maxLength={10000}
            disabled={locked}
          />
        )}
        {invalidSelection && !locked && (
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
        {uncertain && <p role="alert">{t("excuseCommand.uncertainSubmission")}</p>}
        {send.isError && <ErrorState title={t("excuses.sendError")} error={send.error} />}
        {!visible.length && !uncertain && !invalidSelection ? (
          <div className="form-actions">
            <CancelButton onClick={attendance.cancel} dirty={attendance.dirty}>
              {t(attendance.dirty ? "excuses.discard" : "excuses.back")}
            </CancelButton>
          </div>
        ) : (
          <FormActions
            submitLabel={t(uncertain ? "excuseCommand.verify" : "excuses.send")}
            cancelLabel={t(
              uncertain ? "copy.close" : attendance.dirty ? "excuses.discard" : "excuses.back",
            )}
            onCancel={attendance.cancel}
            dirty={attendance.dirty && !uncertain}
            pending={send.isPending}
            disabled={
              !canRequest ||
              (!uncertain &&
                (!student ||
                  !!rangeError ||
                  !chosen.length ||
                  selected.length > 100 ||
                  invalidSelection ||
                  query.isFetching ||
                  query.isError ||
                  !reason.trim()))
            }
          />
        )}
      </form>
    </Panel>
  );
}
