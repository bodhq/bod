import type { ReviewModel } from "../hooks/useAttendanceReview";

import {
  BackButton,
  Badge,
  DateText,
  DetailSection,
  dateLabel,
  NavigationButton,
  NavigationLink,
  PanelHeader,
  PanelToolbar,
  usePermissions,
  useTranslation,
  ValueGroup,
  ValueText,
  valueLabels,
} from "@bod/core";
import { Bell } from "lucide-react";
import { useState } from "react";

import { canResolve, needsExcuse, reviewStatus } from "../attendance-review";
import { lessonLimits, spansDays } from "../lesson-selection";
import { LessonSelection } from "./AttendanceDays";
import { AttendanceDeadline, DeadlineSignals } from "./AttendanceDeadline";
import { AttendanceDecision } from "./AttendanceDecision";
import { AttendanceDuration, AttendanceHours } from "./AttendanceHours";
import { AttendanceReminders } from "./AttendanceReminders";

// pro dochazku jednoho zaka, rozsah omez na vybrane obdobi.
export function StudentAttendance({ model }: { model: ReviewModel }) {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
  const [reminder, setReminder] = useState<string>();
  const { active, decision, select } = model;
  const { records, selection, locked, canDecide } = decision;
  const unresolved = records
    .filter((row) => canResolve(row) && needsExcuse(row))
    .map((row) => row.id);
  const pending = records.some((row) => row.can_decide && row.excuse_state === "pending");
  const firstState = records[0]?.excuse_state;
  const common =
    firstState && records.every((row) => row.excuse_state === firstState)
      ? reviewStatus[firstState]
      : null;
  const name = active?.name ?? records[0]?.student_name ?? t("review.student");
  return (
    <section className="ui-stack student-hours" data-compact="true">
      <div className="ui-master-detail-compact">
        <BackButton
          label={t("review.back")}
          data-pane-focus
          disabled={decision.pending}
          onClick={() => decision.close()}
        />
      </div>
      <PanelHeader
        level="h3"
        title={name}
        description={
          <ValueGroup>
            {active?.groups}
            {common && (
              <Badge kind="status" tone={common.tone}>
                {t(common.key)}
              </Badge>
            )}
          </ValueGroup>
        }
      />
      <PanelToolbar>
        {active?.request ? (
          <NavigationLink href={`/app/classbook?view=decide&request=${active.request}`}>
            {t("review.openRequest")}
          </NavigationLink>
        ) : unresolved.length > 1 &&
          spansDays(records) &&
          unresolved.length <= lessonLimits.resolution ? (
          <LessonSelection
            lessonLimit={lessonLimits.resolution}
            ids={unresolved}
            onChange={select}
            selected={selection}
            disabled={locked}
            label={t("review.selectUnresolved")}
            clearLabel={t("excuses.clearHours")}
          />
        ) : undefined}
      </PanelToolbar>
      {unresolved.length > lessonLimits.resolution && <p>{t("excuses.tooManyHoursDescription")}</p>}
      {pending && !canDecide && <p className="attendance-hint">{t("review.pendingHint")}</p>}
      {!canDecide && !pending && !decision.dirty && <p>{t("deadline.readOnly")}</p>}

      <AttendanceHours
        lessonLimit={lessonLimits.resolution}
        items={records}
        getId={(row) => row.id}
        canSelect={canResolve}
        selected={selection}
        onChange={canDecide ? select : undefined}
        disabled={locked}
      >
        {(row) => {
          const decided = row.unexcused_at || row.excused_at;
          const state = reviewStatus[row.excuse_state];
          const canRemind = can("attendance.excuse") && row.can_decide && needsExcuse(row);
          return (
            <>
              <div className="attendance-hour-info">
                <ValueGroup>
                  {!common && (
                    <Badge kind="status" tone={state.tone}>
                      {t(state.key)}
                    </Badge>
                  )}
                  {active?.groups !== row.group_name && <ValueText>{row.group_name}</ValueText>}
                  {row.late_minutes == null && row.missed_minutes == null && (
                    <Badge kind="status">{valueLabels[row.status]}</Badge>
                  )}
                  <AttendanceDuration late={row.late_minutes} missed={row.missed_minutes} />
                  {decided && <DateText value={decided} label={t("excuses.decided")} />}
                  <DeadlineSignals record={row} />
                </ValueGroup>
                {row.can_decide && row.request_id && !active?.request && (
                  <NavigationLink href={`/app/classbook?view=decide&request=${row.request_id}`}>
                    {t(
                      row.excuse_state === "pending"
                        ? "review.decideRequest"
                        : "review.viewRequest",
                    )}
                  </NavigationLink>
                )}
                {canRemind && (
                  <NavigationButton
                    title={t("deadline.remind")}
                    aria-label={[
                      t("deadline.remind"),
                      row.subject_name,
                      row.starts_at && dateLabel(row.starts_at, true),
                    ]
                      .filter(Boolean)
                      .join(", ")}
                    disabled={locked}
                    aria-haspopup="dialog"
                    onClick={() => setReminder(row.id)}
                  >
                    <Bell size={16} aria-hidden="true" />
                  </NavigationButton>
                )}
              </div>
              {row.can_view_reason !== false && row.excuse_reason && (
                <p>{t("review.previousReason", { reason: row.excuse_reason })}</p>
              )}
              {(row.deadline_at || row.submission_at || row.reminder_at || row.escalation_at) && (
                <DetailSection title={t("review.deadlines")}>
                  <AttendanceDeadline record={row} showSignals={false} />
                </DetailSection>
              )}
              {reminder === row.id && canRemind && (
                <AttendanceReminders
                  onClose={() => setReminder(undefined)}
                  record={row}
                  student={name}
                  locked={locked}
                />
              )}
            </>
          );
        }}
      </AttendanceHours>
      {decision.dirty && (
        <AttendanceDecision model={decision} busy={model.query.isFetching || model.query.isError} />
      )}
    </section>
  );
}
