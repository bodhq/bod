"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { shortId } from "@/core/records/format";
import { addDays, monday, today } from "@/core/time/school";
import { Button } from "@/core/ui/actions/Button";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { Input } from "@/core/ui/forms/Input";
import { ModuleToolbar } from "@/core/ui/layout/Page";
import { ChildPicker } from "@/modules/classbook/components/ChildPicker";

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
  return (
    <div className="ui-stack timetable-workspace">
      <ModuleToolbar>
        <div className="timetable-date-navigation">
          <Button
            variant="outline"
            size="icon"
            aria-label="Předchozí týden"
            onClick={() => setStart(addDays(start, -7))}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </Button>
          <Input
            aria-label="Týden od"
            type="date"
            value={start}
            onChange={(event) => {
              if (event.target.value) setStart(monday(event.target.value));
            }}
          />
          <Button
            variant="outline"
            size="icon"
            aria-label="Další týden"
            onClick={() => setStart(addDays(start, 7))}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </Button>
          <Button variant="outline" onClick={() => setStart(monday(today()))}>
            Dnes
          </Button>
        </div>
        {parent && <ChildPicker value={student} onChange={setStudent} query={children} all />}
      </ModuleToolbar>
      {query.isLoading || bellSchedule.isLoading ? (
        <LoadingState>Načítám rozvrh…</LoadingState>
      ) : query.isError || bellSchedule.isError ? (
        <ErrorState
          title="Rozvrh se nepodařilo načíst"
          error={query.error ?? bellSchedule.error}
          onRetry={() => {
            query.refetch();
            bellSchedule.refetch();
          }}
        />
      ) : !query.data?.length && !bellSchedule.data?.length ? (
        <EmptyState title="V tomto týdnu nemáte naplánovanou výuku">
          Zkuste jiný týden. Publikovaná výuka se zde zobrazí automaticky.
        </EmptyState>
      ) : (
        <ScheduleBoard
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
