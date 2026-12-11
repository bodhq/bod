import {
  DatePicker,
  EmptyState,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  PanelToolbar,
  rowLabel,
  shortId,
  useTranslation as useModuleTranslation,
} from "@bod/core";
import { ChildPicker, schoolRole } from "@bod/school";

import { ReadGrantsButton } from "../../access/ReadGrants";
import { TimetableLesson } from "../../grid/TimetableLesson";
import { AssignmentRequestsButton } from "../../preparation/assignment-requests/AssignmentRequests";
import { PublishedExtraLessons } from "../../substitution/extra/PublishedExtraLessons";
import { ScheduleBoard } from "../components/ScheduleBoard";
import { ScheduleLessonDetail } from "../components/ScheduleLessonDetail";
import { RetiredLessonsButton } from "../history/RetiredLessons";
import { useScheduleWorkspace } from "../useScheduleWorkspace";

export function ScheduleWorkspace() {
  useModuleTranslation("timetable");
  const {
    user,
    can,
    start,
    setStart,
    day,
    setDay,
    setStudent,
    student,
    parent,
    children,
    query,
    bellSchedule,
  } = useScheduleWorkspace();
  if (!can("timetable.read"))
    return (
      <EmptyState title={moduleI18n.t("timetable:copy.youDoNotHaveAccessToThe")}>
        {moduleI18n.t("timetable:copy.draftManagementIsAvailableSeparatelyAccordingTo")}
      </EmptyState>
    );
  const toolbar = (
    <>
      <DatePicker selection="week" required value={start} onChange={setStart} />
      {parent && <ChildPicker value={student} onChange={setStudent} query={children} />}
      {(!parent || !!student) && (
        <RetiredLessonsButton key={`${start}:${student}`} from={start} studentId={student} />
      )}
      <ReadGrantsButton />
      <AssignmentRequestsButton />
    </>
  );
  const feedback =
    parent && children.isPending ? (
      <LoadingState layout="canvas">{moduleI18n.t("timetable:copy.loadingTimetable")}</LoadingState>
    ) : parent && (children.isError || !children.data?.length) ? (
      <ChildPicker value={student} onChange={setStudent} query={children} />
    ) : query.isError || bellSchedule.isError ? (
      <ErrorState
        title={moduleI18n.t("timetable:copy.couldNotLoadTheTimetable")}
        error={query.error ?? bellSchedule.error}
        onRetry={() => {
          query.refetch();
          bellSchedule.refetch();
        }}
      />
    ) : bellSchedule.isLoading ||
      (query.isLoading && !bellSchedule.data?.some((schedule) => schedule.time_slots.length)) ? (
      <LoadingState layout="canvas">{moduleI18n.t("timetable:copy.loadingTimetable")}</LoadingState>
    ) : !query.isLoading && !query.data?.length && !bellSchedule.data?.length ? (
      <EmptyState title={moduleI18n.t("timetable:copy.youHaveNoScheduledLessonsThisWeek")}>
        {moduleI18n.t("timetable:copy.tryAnotherWeekPublishedLessonsAppearHere")}
      </EmptyState>
    ) : null;
  return (
    <div className="ui-stack timetable-workspace">
      {feedback ? (
        <Panel className="ui-stack">
          <PanelHeader title={moduleI18n.t("timetable:copy.weeklyTimetable")} />
          <PanelToolbar>{toolbar}</PanelToolbar>
          {feedback}
        </Panel>
      ) : (
        <ScheduleBoard
          toolbar={toolbar}
          pending={query.isLoading || query.isPlaceholderData || bellSchedule.isPlaceholderData}
          start={start}
          studentId={student}
          personalName={
            parent
              ? (children.data?.find((child) => child.student_id === student)?.name ?? "")
              : user
                ? rowLabel(user)
                : ""
          }
          day={day}
          onDayChange={setDay}
          overview={can("timetable.edit") || can("timetable.substitute")}
          preferredTeacher={schoolRole(user) === "teacher" ? user?.id : undefined}
          lessons={query.data ?? []}
          bellSchedules={bellSchedule.data ?? []}
          renderLesson={(lesson, groupLabel) => {
            return (
              <TimetableLesson
                title={lesson.subject_name}
                code={lesson.subject_code}
                group={lesson.group_name}
                groupLabel={groupLabel}
                compact={can("timetable.edit") || can("timetable.substitute")}
                room={
                  lesson.room_id
                    ? (lesson.room_code ??
                      lesson.room_name ??
                      moduleI18n.t("timetable:copy.room3", { value0: shortId(lesson.room_id) }))
                    : moduleI18n.t("timetable:copy.roomNotAssigned")
                }
                teacher={lesson.teacher_id !== user?.id ? lesson.teacher_name : undefined}
                cancelled={lesson.change_type === "cancelled"}
                warning={
                  lesson.unresolved_reasons.length
                    ? moduleI18n.t("timetable:copy.substitutionRequired")
                    : lesson.change_type === "modified"
                      ? moduleI18n.t("timetable:copy.lessonChanged")
                      : undefined
                }
                detail={
                  <ScheduleLessonDetail
                    lesson={lesson}
                    student={student}
                    schedule={query.data ?? []}
                  />
                }
              />
            );
          }}
        />
      )}
      {(!parent || !!student) && <PublishedExtraLessons from={start} studentId={student} />}
    </div>
  );
}
