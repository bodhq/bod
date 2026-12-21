import type { LessonStudent } from "@bod/api-client/types.gen";

import {
  Badge,
  Button,
  ButtonLink,
  DateBadge,
  DateText,
  DetailList,
  DetailSection,
  dateLabel,
  EmptyState,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  NavigationLink,
  useTranslation as useModuleTranslation,
  ValueGroup,
  ValueText,
  valueLabels,
} from "@bod/core";
import { type LessonDetailProps, ScheduleLessonSummary } from "@bod/timetable";
import { useId, useState } from "react";

import { excuseStates } from "../../attendance/attendance";
import { useScheduleLessonDetail } from "../hooks/useScheduleLessonDetail";
import { journalHref } from "../journal";

function StudentAttendance({
  person,
  pending,
  showName,
}: {
  person: LessonStudent;
  pending: boolean;
  showName: boolean;
}) {
  useModuleTranslation("classbook");
  const record = person.attendance;
  const excuse =
    excuseStates[
      record?.is_excused
        ? "excused"
        : pending
          ? "pending"
          : record?.unexcused_at
            ? "unexcused"
            : "unresolved"
    ];
  return (
    <li className="lesson-attendance-item">
      {showName && <h4 className="font-semibold">{person.name}</h4>}
      <DetailList
        layout="pairs"
        items={[
          {
            key: "attendance",
            label: moduleI18n.t("classbook:copy.attendance"),
            value: (
              <ValueText
                tone={record?.status === "present" ? "success" : record ? "warning" : "neutral"}
              >
                {record
                  ? valueLabels[record.status]
                  : moduleI18n.t("classbook:copy.attendanceNotRecordedYet")}
              </ValueText>
            ),
          },
          ...(record?.status === "late" && record.late_minutes != null
            ? [
                {
                  key: "late",
                  label: moduleI18n.t("classbook:copy.late3").trim(),
                  value: (
                    <span>
                      {record.late_minutes}
                      {moduleI18n.t("classbook:copy.min2")}
                    </span>
                  ),
                },
              ]
            : []),
          ...(record && record.status !== "present" && record.missed_minutes != null
            ? [
                {
                  key: "duration",
                  label: moduleI18n.t("classbook:copy.absence2").trim(),
                  value: (
                    <span>
                      {record.missed_minutes}
                      {moduleI18n.t("classbook:copy.min2")}
                    </span>
                  ),
                },
              ]
            : []),
          ...(record && record.status !== "present"
            ? [
                {
                  key: "excuse",
                  label: moduleI18n.t("classbook:review.status"),
                  value: <ValueText tone={excuse.tone}>{excuse.label}</ValueText>,
                },
              ]
            : []),
          ...(record?.excused_at
            ? [
                {
                  key: "excused",
                  label: moduleI18n.t("classbook:copy.excusedOn"),
                  value: <DateText value={record.excused_at} />,
                },
              ]
            : []),
          ...(record
            ? [
                {
                  key: "recorded",
                  label: moduleI18n.t("classbook:copy.recorded2"),
                  value: <DateText value={record.recorded_at} />,
                },
              ]
            : []),
          ...(record?.note
            ? [
                {
                  key: "note",
                  fullWidth: true,
                  label: moduleI18n.t("classbook:copy.attendanceNote"),
                  value: record.note,
                },
              ]
            : []),
          ...(record?.excuse_reason
            ? [
                {
                  key: "reason",
                  fullWidth: true,
                  label: moduleI18n.t("classbook:copy.reasonForAbsence"),
                  value: record.excuse_reason,
                },
              ]
            : []),
        ]}
      />
    </li>
  );
}

export function ScheduledLessonDetail({ lesson, student, schedule, targets }: LessonDetailProps) {
  useModuleTranslation("classbook");
  const model = useScheduleLessonDetail(lesson, student, schedule);
  const { recorded, participants, summary } = model;
  const [rosterOpen, setRosterOpen] = useState(false);
  const rosterId = useId();
  const journalAction = model.canWrite ? (
    <ButtonLink
      href={journalHref(
        { key: lesson.timetable_entry_id, starts: lesson.starts_at, entry: recorded, lesson },
        model.day,
      )}
      variant="primary"
    >
      {recorded
        ? moduleI18n.t("classbook:copy.openRecord")
        : moduleI18n.t("classbook:copy.recordLesson")}
    </ButtonLink>
  ) : undefined;
  const roster = (
    <ul className="lesson-detail-roster">
      {participants.map((person) => (
        <StudentAttendance
          key={person.student_id}
          person={person}
          showName={!model.personal || participants.length > 1}
          pending={!!person.attendance && !!model.excuses.data?.includes(person.attendance.id)}
        />
      ))}
    </ul>
  );
  return (
    <div className="ui-stack">
      <ScheduleLessonSummary
        targets={targets}
        lesson={lesson}
        recordedRoom={model.recordedRoom}
        status={
          recorded && (
            <>
              <Badge
                kind="status"
                tone={recorded.status === "signed" ? "success" : "neutral"}
                title={
                  recorded.signed_at
                    ? moduleI18n.t("classbook:copy.signed3", {
                        value0: dateLabel(recorded.signed_at, true),
                      })
                    : undefined
                }
              >
                {recorded.status === "signed"
                  ? moduleI18n.t("classbook:copy.signedRecord")
                  : moduleI18n.t("classbook:copy.draftRecord")}
              </Badge>
              {recorded.signed_at && (
                <DateBadge
                  value={recorded.signed_at}
                  label={moduleI18n.t("classbook:copy.signed2")}
                />
              )}
            </>
          )
        }
      />
      {(model.changes.length > 0 ||
        lesson.unresolved_reasons.length > 0 ||
        lesson.change_type === "modified") && (
        <DetailSection title={moduleI18n.t("classbook:copy.teachingChanges")}>
          {model.changes.length > 0 && (
            <DetailList
              items={model.changes.map((change) => ({
                key: change.label,
                label: change.label,
                value: (
                  <div className="ui-stack">
                    <ValueGroup>
                      <ValueText>
                        {moduleI18n.t("classbook:copy.previously")}
                        {change.before}
                      </ValueText>
                      <ValueText tone="info">
                        {moduleI18n.t("classbook:copy.now")}
                        {change.after}
                      </ValueText>
                    </ValueGroup>
                  </div>
                ),
              }))}
            />
          )}
          {!model.changes.length && lesson.change_type === "modified" && (
            <p>{moduleI18n.t("classbook:copy.thisLessonWasChangedFromTheOriginal")}</p>
          )}
          {lesson.unresolved_reasons.map((reason) => (
            <p key={reason}>
              {reason === "teacher_unavailable"
                ? moduleI18n.t("classbook:copy.theTeacherIsUnavailableSubstitutionHasNot")
                : moduleI18n.t("classbook:copy.theRoomIsUnavailableAReplacementHas")}
            </p>
          ))}
        </DetailSection>
      )}
      {!model.canRead ? (
        <EmptyState
          title={moduleI18n.t("classbook:copy.theRecordAndAttendanceAreUnavailableFor")}
        />
      ) : model.loading ? (
        <LoadingState layout="detail">
          {moduleI18n.t("classbook:copy.loadingTheRecordAndAttendance")}
        </LoadingState>
      ) : model.error ? (
        <ErrorState
          title={moduleI18n.t("classbook:copy.couldNotLoadTheRecordAndAttendance")}
          error={model.error}
          onRetry={model.retry}
        />
      ) : (
        <>
          <DetailSection title={moduleI18n.t("classbook:copy.lessonTopic")} actions={journalAction}>
            {recorded?.topic ? (
              <p className="whitespace-pre-wrap">{recorded.topic}</p>
            ) : (
              <p className="panel-description">
                {model.personal
                  ? moduleI18n.t("classbook:copy.theLessonTopicHasNotBeenPublished")
                  : moduleI18n.t("classbook:copy.noLessonTopicHasBeenRecordedYet")}
              </p>
            )}
            {recorded?.note && (
              <DetailList
                items={[
                  {
                    key: "note",
                    label: moduleI18n.t("classbook:copy.internalLessonNote"),
                    value: recorded.note,
                  },
                ]}
              />
            )}
          </DetailSection>
          <DetailSection
            title={
              model.personal
                ? moduleI18n.t("classbook:copy.attendance3")
                : moduleI18n.t("classbook:copy.studentAttendance")
            }
            actions={
              model.personal ? (
                <NavigationLink
                  href={`/app/classbook?view=attendance${student ? `&student=${encodeURIComponent(student)}` : ""}`}
                >
                  {moduleI18n.t("classbook:copy.attendanceAndExcuses")}
                </NavigationLink>
              ) : undefined
            }
          >
            {!recorded ? (
              <p className="panel-description">
                {model.personal
                  ? moduleI18n.t("classbook:copy.attendanceHasNotBeenRecordedAMissing")
                  : moduleI18n.t("classbook:copy.attendanceHasNotBeenRecordedForThis")}
              </p>
            ) : !participants.length ? (
              <p className="panel-description">
                {moduleI18n.t("classbook:copy.noLessonParticipantsAreAvailableForThis")}
              </p>
            ) : model.personal ? (
              roster
            ) : (
              <>
                <ValueGroup>
                  <ValueText tone="success">
                    {moduleI18n.t("classbook:copy.present3")}
                    {summary.present}
                  </ValueText>
                  {summary.absent > 0 && (
                    <ValueText tone="warning">
                      {moduleI18n.t("classbook:copy.absent3")}
                      {summary.absent}
                    </ValueText>
                  )}
                  {summary.late > 0 && (
                    <ValueText>
                      {moduleI18n.t("classbook:copy.lateArrival")}
                      {summary.late}
                    </ValueText>
                  )}
                  {summary.released > 0 && (
                    <ValueText>
                      {moduleI18n.t("classbook:copy.leftEarly")}
                      {summary.released}
                    </ValueText>
                  )}
                  {summary.missing > 0 && (
                    <ValueText>
                      {moduleI18n.t("classbook:copy.notRecorded")}
                      {summary.missing}
                    </ValueText>
                  )}
                </ValueGroup>
                <div className="ui-detail-section-actions">
                  <Button
                    variant="secondary"
                    aria-expanded={rosterOpen}
                    aria-controls={rosterId}
                    onClick={() => setRosterOpen(!rosterOpen)}
                  >
                    {rosterOpen
                      ? moduleI18n.t("classbook:copy.hideStudentList")
                      : moduleI18n.t("classbook:copy.studentAttendance2", {
                          value0: participants.length,
                        })}
                  </Button>
                </div>
                <div id={rosterId} hidden={!rosterOpen}>
                  {roster}
                </div>
              </>
            )}
            {model.excuses.isFetching && (
              <p role="status">{moduleI18n.t("classbook:copy.checkingExcuseRequestStatus")}</p>
            )}
            {model.excuses.isError && (
              <ErrorState
                title={moduleI18n.t("classbook:copy.couldNotVerifyExcuseRequestStatus")}
                error={model.excuses.error}
                onRetry={() => model.excuses.refetch()}
              />
            )}
          </DetailSection>
        </>
      )}
    </div>
  );
}
