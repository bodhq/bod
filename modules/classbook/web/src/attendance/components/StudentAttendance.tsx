import type { ReviewModel } from "../hooks/useAttendanceReview";

import {
  DateText,
  DisclosureSummary,
  NavigationButton,
  NavigationLink,
  PanelHeader,
  usePermissions,
  useTranslation,
  ValueGroup,
  ValueText,
  valueLabels,
} from "@bod/core";
import { ArrowLeft, Bell } from "lucide-react";
import { useState } from "react";

import { canResolve, needsExcuse, reviewStatus } from "../attendance-review";
import { lessonLimit, spansDays } from "../lesson-selection";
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
  const name = active?.name ?? records[0]?.student_name ?? t("review.student");
  return (
    <section className="ui-stack" data-compact="true">
      <div className="ui-master-detail-compact">
        <NavigationButton
          data-pane-focus
          size="default"
          disabled={decision.pending}
          onClick={() => decision.close()}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {t("review.back")}
        </NavigationButton>
      </div>
      <PanelHeader
        level="h3"
        title={name}
        description={active?.groups}
        actions={
          active?.request ? (
            <NavigationLink href={`/app/classbook?view=decide&request=${active.request}`}>
              {t("review.openRequest")}
            </NavigationLink>
          ) : unresolved.length > 1 && spansDays(records) && unresolved.length <= lessonLimit ? (
            <LessonSelection
              ids={unresolved}
              onChange={select}
              selected={selection}
              disabled={locked}
              label={t("review.selectUnresolved")}
              clearLabel={t("excuses.clearHours")}
            />
          ) : undefined
        }
      />
      {unresolved.length > lessonLimit && <p>{t("excuses.tooManyHoursDescription")}</p>}
      {pending && !canDecide && <p className="attendance-hint">{t("review.pendingHint")}</p>}
      {!canDecide && !pending && !decision.dirty && <p>{t("deadline.readOnly")}</p>}

      <AttendanceHours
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
                  <ValueText emphasis tone={state.tone}>
                    {t(state.key)}
                  </ValueText>
                  {active?.groups !== row.group_name && <ValueText>{row.group_name}</ValueText>}
                  {row.late_minutes == null && row.missed_minutes == null && (
                    <ValueText>{valueLabels[row.status]}</ValueText>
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
                    size="default"
                    disabled={locked}
                    aria-expanded={reminder === row.id}
                    onClick={() => setReminder(reminder === row.id ? undefined : row.id)}
                  >
                    <Bell size={16} aria-hidden="true" />
                    {t("deadline.remind")}
                  </NavigationButton>
                )}
              </div>
              {row.can_view_reason !== false && row.excuse_reason && (
                <p>{t("review.previousReason", { reason: row.excuse_reason })}</p>
              )}
              {(row.deadline_at || row.submission_at || row.reminder_at || row.escalation_at) && (
                <details>
                  <DisclosureSummary tabIndex={0}>{t("review.deadlines")}</DisclosureSummary>
                  <AttendanceDeadline record={row} showSignals={false} />
                </details>
              )}
              {reminder === row.id && canRemind && (
                <AttendanceReminders record={row} student={name} locked={locked} />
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
