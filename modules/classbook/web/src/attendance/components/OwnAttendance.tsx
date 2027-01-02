import { zExcuseRequest } from "@bod/api-client/zod.gen";
import {
  Badge,
  CancelButton,
  DisclosureSummary,
  dateLabel,
  EmptyState,
  ErrorState,
  FormActions,
  ItemTitle,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  Skeleton,
  Stack,
  Textarea,
  useTranslation,
  ValueGroup,
  ValueText,
  valueLabels,
} from "@bod/core";

import { useOwnAttendance } from "../hooks/useOwnAttendance";
import { lessonLimits, spansDays } from "../lesson-selection";
import { LessonSelection } from "./AttendanceDays";
import { AttendanceDeadline } from "./AttendanceDeadline";
import { AttendanceHours } from "./AttendanceHours";
import { AttendancePeriodFields } from "./AttendancePeriodFields";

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
    <Panel stack className="classbook-request">
      <PanelHeader
        variant="page"
        title={t("excuses.newTitle")}
        description={t("excuses.newDescription")}
      />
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
              <ul className="ui-plain-list ui-stack" data-selection-enabled={canRequest}>
                <li>
                  <Skeleton variant="control" />
                </li>
                <li>
                  <Skeleton variant="control" />
                </li>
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
          <Stack spacing="compact">
            <ItemTitle>{t("excuses.availableDays")}</ItemTitle>
            <div className="page-actions">
              {attendance.availableDays.map(([date, count]) => (
                <NavigationButton
                  key={date}
                  size="default"
                  disabled={locked}
                  onClick={() => attendance.setPeriod({ from: date, to: date })}
                >
                  {t("excuses.dayChoice", { date: dateLabel(date), count })}
                </NavigationButton>
              ))}
            </div>
          </Stack>
        ) : !visible.length ? (
          <EmptyState title={t("excuses.noHours")} description={t("excuses.noHoursDescription")} />
        ) : (
          <>
            <ValueGroup>
              <ValueText>{t("excuses.hourCount", { count: chosen.length })}</ValueText>
              {studentName && <ValueText>{studentName}</ValueText>}
            </ValueGroup>
            <Stack spacing="compact">
              {canRequest && spansDays(eligible) && (
                <PanelToolbar compact>
                  <LessonSelection
                    lessonLimit={lessonLimits.request}
                    ids={eligible.map((row) => row.id)}
                    selected={selected}
                    disabled={locked}
                    onChange={setSelected}
                    label={t("excuses.restoreHours")}
                    clearLabel={t("excuses.clearHours")}
                  />
                </PanelToolbar>
              )}
              <AttendanceHours
                lessonLimit={lessonLimits.request}
                key={`${student}:${attendance.period.from}:${attendance.period.to}`}
                items={visible}
                selected={selected}
                getId={(row) => row.id}
                canSelect={(row) => row.can_request_excuse || selected.includes(row.id)}
                onChange={canRequest ? setSelected : undefined}
                disabled={locked}
              >
                {(row) => (
                  <>
                    <ValueGroup>
                      <Badge kind="status">{valueLabels[row.status]}</Badge>
                      <ValueText>
                        {row.absence_minutes == null
                          ? t("copy.durationUnavailable")
                          : t("summary.minutes", { count: row.absence_minutes })}
                      </ValueText>
                      {!row.can_request_excuse && (
                        <ValueText tone="warning">
                          {t("copy.thisLessonCannotBeAddedToThe")}
                        </ValueText>
                      )}
                    </ValueGroup>
                    {(row.deadline_at || row.submission_at) && <AttendanceDeadline record={row} />}
                    {row.excuse_reason && (
                      <details>
                        <DisclosureSummary tabIndex={0}>{t("review.reason")}</DisclosureSummary>
                        <p>{row.excuse_reason}</p>
                      </details>
                    )}
                  </>
                )}
              </AttendanceHours>
            </Stack>
          </>
        )}
        {(!!visible.length || !!reason || uncertain) && (
          <Textarea
            label={t("excuses.reason")}
            description={t("excuses.reasonDescription")}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
            maxLength={zExcuseRequest.shape.reason.maxLength ?? undefined}
            disabled={locked}
          />
        )}
        {invalidSelection && !locked && (
          <ErrorState
            title={t("excuses.selectionChanged")}
            message={t("excuses.selectionChangedDescription")}
          />
        )}
        {selected.length > lessonLimits.request && (
          <ErrorState
            title={t("excuses.tooManyHours", { limit: lessonLimits.request })}
            message={t("excuses.tooManyHoursDescription")}
          />
        )}
        {uncertain && <p role="alert">{t("excuseCommand.uncertainSubmission")}</p>}
        {send.isError && <ErrorState title={t("excuses.sendError")} error={send.error} />}
        {!visible.length && !uncertain && !invalidSelection ? (
          <div className="form-actions">
            {attendance.dirty ? (
              <CancelButton onClick={attendance.cancel} dirty>
                {t("excuses.discard")}
              </CancelButton>
            ) : (
              <NavigationButton size="default" onClick={attendance.cancel}>
                {t("excuses.back")}
              </NavigationButton>
            )}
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
              !student ||
              (attendance.parent && attendance.children.isFetching) ||
              (!uncertain &&
                (!!rangeError ||
                  !chosen.length ||
                  selected.length > lessonLimits.request ||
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
