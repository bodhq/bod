import type { ReactNode } from "react";
import type { AttendanceView } from "../attendance";

import {
  Badge,
  BadgeGroup,
  Checkbox,
  DisclosureSummary,
  dateLabel,
  i18n as moduleI18n,
  Skeleton,
  useTranslation,
  valueLabels,
} from "@bod/core";

import { excuseStates } from "../attendance";
import { AttendanceDeadline } from "./AttendanceDeadline";
import { AttendanceLessonSummary } from "./AttendanceLessonSummary";

export function AttendanceRecordRow({
  record,
  checked,
  onCheckedChange,
  selectionEnabled,
  busy = false,
  selectionLimitReached = false,
}: {
  record: AttendanceView;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  selectionEnabled: boolean;
  busy?: boolean;
  selectionLimitReached?: boolean;
}) {
  const { t } = useTranslation("classbook");
  const state = excuseStates[record.excuse_state];
  const reason = record.can_request_excuse
    ? undefined
    : record.excuse_state === "excused"
      ? moduleI18n.t("classbook:copy.thisLessonHasAlreadyBeenExcused")
      : record.excuse_state === "pending"
        ? moduleI18n.t("classbook:copy.thisLessonIsPartOfYourPending")
        : record.status === "present"
          ? moduleI18n.t("classbook:copy.anExcuseIsNotRequestedForAttendance")
          : moduleI18n.t("classbook:copy.thisLessonCannotBeAddedToThe");
  const showReason = selectionEnabled && !!reason && !checked;
  const reasonId = `attendance-selection-${record.id}`;
  return (
    <AttendanceRecordFrame
      selection={
        selectionEnabled && (
          <Checkbox
            checked={checked}
            disabled={busy || (!checked && (!record.can_request_excuse || selectionLimitReached))}
            aria-describedby={showReason ? reasonId : undefined}
            title={
              reason ??
              (!checked && selectionLimitReached
                ? moduleI18n.t("classbook:copy.oneRequestCanContainNoMoreThan")
                : undefined)
            }
            aria-label={t("copy.selectAbsence", {
              subject: record.subject_name,
              date: record.starts_at
                ? dateLabel(record.starts_at, true)
                : t("copy.dateNotSpecified"),
            })}
            onChange={(event) => onCheckedChange(event.target.checked)}
          />
        )
      }
    >
      <AttendanceLessonSummary
        record={record}
        showGroup={false}
        metadata={
          <>
            <Badge kind="status" tone={state.tone}>
              {state.label}
            </Badge>
            <Badge kind="status">
              {record.absence_minutes == null
                ? moduleI18n.t("classbook:copy.durationUnavailable", {
                    value0: valueLabels[record.status] ?? "",
                  })
                : moduleI18n.t("classbook:copy.min3", {
                    value0: valueLabels[record.status] ?? "",
                    value1: record.absence_minutes,
                  })}
            </Badge>
          </>
        }
      >
        {showReason && (
          <p id={reasonId} className="attendance-hint">
            {reason}
          </p>
        )}
        {(record.deadline_at || record.submission_at) && <AttendanceDeadline record={record} />}
        {record.excuse_reason && (
          <details>
            <DisclosureSummary tabIndex={0}>{t("review.reason")}</DisclosureSummary>
            <p>{record.excuse_reason}</p>
          </details>
        )}
      </AttendanceLessonSummary>
    </AttendanceRecordFrame>
  );
}

function AttendanceRecordFrame({
  selection,
  children,
}: {
  selection?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="personal-attendance-row">
      {selection}
      {children}
    </li>
  );
}

export function AttendanceRecordLoading({ selectionEnabled }: { selectionEnabled: boolean }) {
  return (
    <AttendanceRecordFrame selection={selectionEnabled ? <Skeleton variant="badge" /> : undefined}>
      <div className="excuse-section">
        <Skeleton />
        <BadgeGroup>
          <Skeleton variant="badge" />
          <Skeleton variant="badge" />
          <Skeleton variant="badge" />
          <Skeleton variant="badge" />
        </BadgeGroup>
      </div>
    </AttendanceRecordFrame>
  );
}
