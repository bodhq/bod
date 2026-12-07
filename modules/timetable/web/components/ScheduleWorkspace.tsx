import {
  DatePicker,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  shortId,
} from "@bod/core";
import { ChildPicker } from "@bod/school";

import { useScheduleWorkspace } from "../hooks/useScheduleWorkspace";
import { ScheduleBoard } from "./ScheduleBoard";
import { ScheduleLessonDetail } from "./ScheduleLessonDetail";
import { TimetableLesson } from "./TimetableLesson";

export function ScheduleWorkspace() {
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
      <EmptyState title="K rozvrhu nemáte oprávnění">
        Správa návrhů je dostupná samostatně podle vaší provozní role.
      </EmptyState>
    );
  const toolbar = (
    <>
      <DatePicker selection="week" required value={start} onChange={setStart} />
      {parent && <ChildPicker value={student} onChange={setStudent} query={children} all />}
    </>
  );
  const feedback =
    query.isError || bellSchedule.isError ? (
      <ErrorState
        title="Rozvrh se nepodařilo načíst"
        error={query.error ?? bellSchedule.error}
        onRetry={() => {
          query.refetch();
          bellSchedule.refetch();
        }}
      />
    ) : bellSchedule.isLoading ||
      (query.isLoading && !bellSchedule.data?.some((schedule) => schedule.time_slots.length)) ? (
      <LoadingState layout="canvas">Načítám rozvrh…</LoadingState>
    ) : !query.isLoading && !query.data?.length && !bellSchedule.data?.length ? (
      <EmptyState title="V tomto týdnu nemáte naplánovanou výuku">
        Zkuste jiný týden. Publikovaná výuka se zde zobrazí automaticky.
      </EmptyState>
    ) : null;
  return (
    <div className="ui-stack timetable-workspace">
      {feedback ? (
        <Panel className="ui-stack">
          <PanelHeader title="Týdenní rozvrh" />
          <PanelToolbar>{toolbar}</PanelToolbar>
          {feedback}
        </Panel>
      ) : (
        <ScheduleBoard
          toolbar={toolbar}
          pending={query.isLoading || query.isPlaceholderData || bellSchedule.isPlaceholderData}
          start={start}
          day={day}
          onDayChange={setDay}
          overview={can("timetable.edit")}
          preferredTeacher={user?.active_role === "teacher" ? user.id : undefined}
          lessons={query.data ?? []}
          bellSchedules={bellSchedule.data ?? []}
          renderLesson={(lesson) => {
            return (
              <TimetableLesson
                title={lesson.subject_name}
                code={lesson.subject_code}
                group={lesson.group_name}
                room={
                  lesson.room_id
                    ? (lesson.room_code ?? lesson.room_name ?? `Učebna ${shortId(lesson.room_id)}`)
                    : "Učebna neurčena"
                }
                teacher={lesson.teacher_id !== user?.id ? lesson.teacher_name : undefined}
                cancelled={lesson.change_type === "cancelled"}
                warning={
                  lesson.unresolved_reasons.length
                    ? "Vyžaduje suplování"
                    : lesson.change_type === "modified"
                      ? "Změna výuky"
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
    </div>
  );
}
