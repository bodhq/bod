import type { ReactNode } from "react";
import type { AttendanceView } from "../attendance";

import {
  Badge,
  BadgeGroup,
  Checkbox,
  DisclosureSummary,
  dateLabel,
  Skeleton,
  useTranslation,
  valueLabels,
} from "@bod/core";

import { excuseStates } from "../attendance";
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
      ? "Hodina už je omluvená."
      : record.excuse_state === "pending"
        ? "Hodina je součástí vaší čekající žádosti."
        : record.status === "present"
          ? "U přítomnosti se o omluvení nežádá."
          : "Tuto hodinu nyní nelze přidat do žádosti.";
  const showReason = selectionEnabled && !!reason && !checked;
  const reasonId = `attendance-selection-${record.id}`;
  const lesson = `${record.subject_name}, ${record.starts_at ? dateLabel(record.starts_at, true) : "Termín neuveden"}`;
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
                ? "V jedné žádosti lze vybrat nejvýše 100 hodin."
                : undefined)
            }
            label={<span className="sr-only">Vybrat: {lesson}</span>}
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
            <Badge tone={state.tone}>{state.label}</Badge>
            <Badge>
              {record.absence_minutes == null
                ? `${valueLabels[record.status]}, délka neuvedena`
                : `${valueLabels[record.status]} ${record.absence_minutes} min`}
            </Badge>
          </>
        }
      >
        {showReason && (
          <p id={reasonId} className="attendance-hint">
            {reason}
          </p>
        )}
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
