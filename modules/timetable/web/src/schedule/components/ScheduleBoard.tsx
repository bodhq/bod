import type { ExtraPublicRead, ScheduleLesson } from "@bod/api-client/types.gen";
import type { useScheduleWorkspace } from "../hooks/useScheduleWorkspace";

import {
  addDays,
  dateLabel,
  EmptyState,
  ErrorState,
  personIdFor,
  rowLabel,
  schoolDay,
  timeLabel,
  useTranslation,
} from "@bod/core";
import { ChildPicker, schoolRole } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { ReadGrantsButton } from "../../access/views/ReadGrants";
import { CalendarSubscriptionAction } from "../../exports/components/CalendarSubscriptions";
import { PublishedControls } from "../../exports/components/PublishedControls";
import { ReadPermanentExport } from "../../exports/components/ReadPermanentExport";
import { ScheduleExports } from "../../exports/components/ScheduleExports";
import {
  usePublishedSchedule,
  usePublishedTemplate,
} from "../../exports/hooks/usePublishedSchedule";
import { TimetableGrid } from "../../grid/components/TimetableGrid";
import {
  type CellLesson,
  TimetableCell,
  TimetableLesson,
} from "../../grid/components/TimetableLesson";
import { classGroupLabel } from "../../grid/names";
import { pendingPeriods, scheduleDays, schedulePeriods } from "../../grid/schedule-periods";
import { AssignmentRequestsButton } from "../../preparation/assignment-requests/views/AssignmentRequests";
import { PublishedExtraLessons } from "../../substitution/extra/components/PublishedExtraLessons";
import { type BoardLesson, hasMissingClassData, lessonKey, lessonRoom } from "../board-lesson";
import {
  belongs,
  commonClassLabel,
  indexSchedule,
  lessonChanges,
  lessonMatcher,
  useScheduleEntities,
} from "../entities";
import { RetiredLessonsButton } from "../history/components/RetiredLessons";
import { scheduleQueries } from "../queries";
import "../workspace.css";
import { LessonContext } from "./LessonContext";
import { NextTeachingDay } from "./NextTeachingDay";
import { AgendaChanges } from "./ScheduleLessonDetail";
import { lunchPeriod, ScheduleLunch, scheduleLunchIntervals } from "./ScheduleLunch";
import { ScheduleToolbar } from "./ScheduleToolbar";
import { WeekChanges } from "./WeekChanges";

const empty: ScheduleLesson[] = [];
const noExtras: ExtraPublicRead[] = [];
type Model = ReturnType<typeof useScheduleWorkspace>;

export function ScheduleBoard({ model }: { model: Model }) {
  const { t, i18n } = useTranslation("timetable");
  const {
    user,
    can,
    start,
    end,
    day,
    setDay,
    student,
    setStudent,
    parent,
    children,
    query,
    bellSchedule,
  } = model;
  const { regular, setRegular } = model;
  const overview = can("timetable.edit") || can("timetable.substitute");
  const teacher = schoolRole(user) === "teacher" ? personIdFor(user) : undefined;
  const locale = i18n.resolvedLanguage ?? "cs";
  const authorized = !parent || !!student;
  const lessons = authorized && (!parent || !query.isError) ? (query.data ?? empty) : empty;
  const publication = usePublishedTemplate(
    { from: start, studentId: student },
    regular && authorized,
    7,
  );
  const showExtras =
    authorized && !regular && can("timetable.read") && (!parent || can("profile.self.read"));
  const extras = useQuery({ ...scheduleQueries.extras(start, end, student), enabled: showExtras });
  const publishedExtras = showExtras && extras.data ? extras.data : noExtras;
  const entities = useScheduleEntities(
    lessons,
    overview,
    personIdFor(user) ?? "",
    locale,
    publishedExtras,
    teacher,
    regular ? publication.template?.entries : undefined,
  );
  const { selected, visible, scope } = entities;
  const personalName = parent
    ? (children.data?.find((child) => child.student_id === student)?.name ?? "")
    : user
      ? rowLabel(user)
      : "";
  const name = overview ? (selected?.label ?? "") : personalName;
  const groupIds = useMemo(() => [...new Set(visible.map((lesson) => lesson.group_id))], [visible]);
  const selection = { from: start, studentId: student, selection: scope, groupIds, name };
  const published = usePublishedSchedule(publication, selection);
  const { sheet, template } = published;
  const lunch = useQuery({
    ...scheduleQueries.lunch(start, student),
    enabled: showExtras,
  });
  const lessonScope = overview ? scope : teacher && !student ? `teacher:${teacher}` : "";
  const scopedExtras = useMemo(
    () => publishedExtras.filter((lesson) => belongs(lesson, lessonScope)),
    [publishedExtras, lessonScope],
  );
  const displayed = useMemo(
    () => [...visible, ...scopedExtras.filter((lesson) => lesson.status === "published")],
    [visible, scopedExtras],
  );
  const missingClassData =
    showExtras && selected?.kind === "class" && hasMissingClassData(publishedExtras);
  const incomplete = showExtras && (!extras.isSuccess || missingClassData || query.isError);
  const childProblem = parent && !student && !children.isPending;
  const pending =
    !childProblem &&
    (!authorized ||
      query.isLoading ||
      (showExtras && extras.isPending && !displayed.length && !query.isError) ||
      (regular ? published.query.isPending : bellSchedule.isPending && !displayed.length));
  const error = query.error ?? (regular ? published.query.error : bellSchedule.error);
  const failed =
    !!error && (parent || !query.data || (regular ? !published.query.data : !bellSchedule.data));
  const retry = () => {
    void query.refetch();
    void (regular ? published.query : bellSchedule).refetch();
    if (showExtras && lunch.isError) void lunch.refetch();
    if (showExtras && extras.isError) void extras.refetch();
  };
  const { dates, rows } = useMemo(() => indexSchedule(displayed, locale), [displayed, locale]);
  const realSlots = useMemo(
    () => schedulePeriods(displayed, bellSchedule.data ?? []),
    [displayed, bellSchedule.data],
  );
  const periods = regular
    ? (sheet?.slots.map((slot) => ({
        id: slot.id,
        position: slot.position,
        start: slot.start_time.slice(0, 5),
        end: slot.end_time.slice(0, 5),
      })) ?? [])
    : realSlots;
  const slots =
    childProblem || failed || (!pending && entities.unavailable)
      ? []
      : pending && !regular && !query.data
        ? authorized
          ? pendingPeriods(bellSchedule.data)
          : []
        : periods;
  const weekend = regular
    ? sheet?.days.length === 7
    : [addDays(start, 5), addDays(start, 6)].some((date) => dates.has(date));
  const days = useMemo(
    () =>
      scheduleDays(start, locale, regular).map((date) => {
        if (regular || pending || failed || !authorized || entities.unavailable || !lunch.data)
          return date;
        const intervals = scheduleLunchIntervals(lunch.data, date.id, lessonScope);
        if (!intervals.length) return date;
        const slot = lunchPeriod(intervals, realSlots, (period) =>
          rows.has(`${date.id}:${period.id}`),
        );
        return slot
          ? { ...date, breakPeriod: { ...slot, label: t("schedule.lunch") } }
          : { ...date, summary: <ScheduleLunch intervals={intervals} /> };
      }),
    [
      start,
      locale,
      regular,
      pending,
      failed,
      authorized,
      entities.unavailable,
      lunch.data,
      lessonScope,
      realSlots,
      rows,
      t,
    ],
  );
  const root = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<BoardLesson>();
  const changes = useMemo(
    () =>
      visible
        .filter(lessonMatcher("", true))
        .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)),
    [visible],
  );
  useEffect(() => {
    if (!target || day !== schoolDay(target.starts_at) || model.view !== "day") return;
    const frame = requestAnimationFrame(() => {
      const button = root.current?.querySelector<HTMLButtonElement>(
        `[data-lesson-id="${CSS.escape(lessonKey(target))}"] button.timetable-lesson-content`,
      );
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: "center", inline: "nearest" });
      setTarget(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [day, model.view, target]);
  const goToLesson = (lesson: BoardLesson) => {
    setTarget(lesson);
    setDay(schoolDay(lesson.starts_at), { scheduleView: "day" });
  };
  const personalClass = useMemo(() => {
    if (overview || (!parent && schoolRole(user) !== "student")) return;
    return commonClassLabel(lessons);
  }, [lessons, overview, parent, user]);
  const className = selected?.kind === "class" ? selected.name : personalClass;
  const lessonStatus = (lesson: BoardLesson) => {
    if ("id" in lesson) return t("extra.title");
    if (lesson.change_type !== "modified") return;
    const changes = lessonChanges(lesson);
    return (
      [
        changes.teacher && t("board.teacherChange"),
        changes.room && t("board.roomChange"),
        changes.time && t("board.timeChange"),
      ]
        .filter(Boolean)
        .join(" · ") || t("board.change")
    );
  };
  const lessonProps = (lesson: BoardLesson): CellLesson => {
    const common: CellLesson = {
      id: lessonKey(lesson),
      subjectId: lesson.subject_id,
      title: lesson.subject_name,
      group: lesson.group_name,
      groupLabel: selected?.kind === "group" ? "" : classGroupLabel(lesson.group_name, className),
      teacher: lesson.teacher_name,
      hideTeacher: lessonScope === `teacher:${lesson.teacher_id}`,
      room: lessonRoom(lesson) ?? t("board.noRoom"),
      hideRoom: selected?.kind === "room",
      description: t("board.timing", {
        day: dateLabel(lesson.starts_at),
        from: timeLabel(lesson.starts_at),
        to: timeLabel(lesson.ends_at),
      }),
      warning: lesson.unresolved_reasons?.length ? t("copy.substitutionRequired") : undefined,
    };
    if ("id" in lesson) return { ...common, status: lessonStatus(lesson) };
    return {
      ...common,
      code: lesson.subject_code,
      changes: lesson.change_type === "modified" ? lessonChanges(lesson) : undefined,
      agendaNotice:
        model.view === "day" &&
        (lesson.change_type === "modified" || lesson.change_type === "cancelled") ? (
          <AgendaChanges lesson={lesson} schedule={lessons} />
        ) : undefined,
      cancelled: lesson.change_type === "cancelled",
      status: lessonStatus(lesson),
      detail: (
        <LessonContext lesson={lesson} student={student} schedule={lessons} model={entities} />
      ),
    };
  };
  const dayIndex = new Map(days.map((date, index) => [date.id, index]));
  const slotIndex = new Map(periods.map((slot, index) => [slot.id, index]));
  const regularCell = (day: string, period: string) =>
    sheet?.days[dayIndex.get(day) ?? -1]?.cells[slotIndex.get(period) ?? -1];
  const title = [
    name,
    t(regular ? "board.regular" : "board.actual"),
    `${dateLabel(start)} – ${dateLabel(addDays(start, 6))}`,
  ]
    .filter(Boolean)
    .join(", ");
  const canExport = authorized && !pending && !failed && !entities.unavailable;
  const nextDay = !regular && !incomplete && canExport && (!overview || scope) && (
    <NextTeachingDay
      day={day}
      nextWeek={end}
      visible={displayed}
      scope={lessonScope}
      student={student}
      onChoose={setDay}
    />
  );
  const info = childProblem ? (
    <ChildPicker value={model.childValue} onChange={setStudent} query={children} />
  ) : error ? (
    <ErrorState title={t("copy.couldNotLoadTheTimetable")} error={error} onRetry={retry} />
  ) : pending ? null : showExtras && extras.isError ? (
    <ErrorState title={t("board.extraError")} error={extras.error} onRetry={extras.refetch} />
  ) : showExtras && extras.isPending ? (
    <p role="status" className="sr-only">
      {t("copy.loadingTimetable")}
    </p>
  ) : entities.unavailable ? (
    <EmptyState title={t("board.missing")} />
  ) : regular ? (
    !published.ready ? (
      <EmptyState title={t("board.noPublished")} />
    ) : null
  ) : missingClassData ? (
    <p role="status">{t("board.classExtras")}</p>
  ) : !displayed.length ? (
    <div className="schedule-empty">
      <p role="status">{t(slots.length || lessons.length ? "board.empty" : "board.unavailable")}</p>
      {nextDay}
    </div>
  ) : null;
  return (
    <div ref={root} className="timetable-workspace ui-safe-inline">
      <TimetableGrid
        workspace
        corner={personalClass}
        incomplete={incomplete}
        dated={!regular}
        pending={pending}
        perspective={[scope, regular, published.week, template?.version.id].join(":")}
        label={title}
        days={days}
        weekdaysOnly={!weekend}
        periods={slots}
        feedback={info}
        dayOffAction={nextDay}
        selectedDay={day}
        onOpenDay={(date) => setDay(date, { scheduleView: "day" })}
        view={model.view}
        onViewChange={model.setView}
        controls={(daily, mode) => (
          <>
            <ScheduleToolbar
              date={day}
              onDate={setDay}
              onShift={model.shiftDay}
              daily={daily}
              mode={mode}
              child={
                parent && !childProblem ? (
                  <ChildPicker compact value={student} onChange={setStudent} query={children} />
                ) : undefined
              }
              entity={overview ? entities : undefined}
              regular={regular}
              onVariant={setRegular}
              prioritizeToday={!incomplete && (!overview || !!scope)}
              lessons={canExport && !error ? displayed : empty}
              onChoose={goToLesson}
              status={lessonStatus}
              changes={
                <WeekChanges
                  lessons={regular || pending || error || childProblem ? undefined : changes}
                  onChoose={goToLesson}
                />
              }
              printAction={
                <ReadPermanentExport
                  {...selection}
                  disabled={!canExport}
                  name={selected?.name ?? personalName}
                  className={className}
                  initialVersion={regular ? template?.version.id : undefined}
                  initialWeek={regular ? published.week : undefined}
                />
              }
              actions={
                <>
                  {authorized && (
                    <RetiredLessonsButton key={start + student} from={start} studentId={student} />
                  )}
                  <ReadGrantsButton />
                  <AssignmentRequestsButton />
                  {authorized && (
                    <CalendarSubscriptionAction
                      key={student}
                      studentId={student}
                      name={personalName}
                    />
                  )}
                  {canExport && !regular && (
                    <ScheduleExports
                      overview={overview}
                      from={start}
                      studentId={student}
                      lessons={displayed}
                      incomplete={incomplete || !showExtras}
                      title={title}
                    />
                  )}
                  {regular && template && (
                    <p className="schedule-validity">
                      <span>{template.version.name}</span>
                      {template.version.valid_from && (
                        <span>
                          {t("board.validFrom", { date: dateLabel(template.version.valid_from) })}
                        </span>
                      )}
                      {template.version.valid_to && (
                        <span>
                          {t("board.validTo", {
                            date: dateLabel(addDays(template.version.valid_to, -1)),
                          })}
                        </span>
                      )}
                    </p>
                  )}
                </>
              }
            />
            {regular && <PublishedControls model={published} />}
          </>
        )}
        footer={
          showExtras && !pending && !error && !childProblem && lunch.isError ? (
            <ErrorState
              title={t("schedule.lunchUnverified")}
              error={lunch.error}
              onRetry={lunch.refetch}
            />
          ) : null
        }
        blockKey={(row, slot) => {
          if (regular) {
            const cell = regularCell(row.id, slot.id);
            const item = cell?.length === 1 ? cell[0] : undefined;
            return item && JSON.stringify([item.assignmentId, item.roomId, item.weekCodes]);
          }
          const cell = rows.get(`${row.id}:${slot.id}`);
          const item = cell?.length === 1 ? cell[0] : undefined;
          if (
            !item ||
            "id" in item ||
            item.change_type === "modified" ||
            item.change_type === "cancelled" ||
            item.unresolved_reasons?.length
          )
            return;
          return JSON.stringify([item.subject_id, item.group_id, item.teacher_id, item.room_id]);
        }}
        renderCell={(row, slot) => {
          if (pending) return <TimetableLesson pending title="" />;
          if (regular) {
            const cell = regularCell(row.id, slot.id);
            return cell?.length ? (
              <TimetableCell
                fold={model.view === "week"}
                lessons={cell.map((item) => ({
                  id: item.id,
                  subjectId: item.subjectId,
                  title: item.subject,
                  code: item.code,
                  group: item.group,
                  groupLabel:
                    selected?.kind === "group" ? "" : classGroupLabel(item.group, className),
                  teacher: item.teacher,
                  hideTeacher:
                    scope === `teacher:${item.teacherId}` ||
                    (!overview && teacher === item.teacherId),
                  room: item.room ?? t("board.noRoom"),
                  hideRoom: selected?.kind === "room",
                  status: item.weekCodes.join(", "),
                }))}
              />
            ) : null;
          }
          const cell = rows.get(`${row.id}:${slot.id}`);
          return cell?.length ? (
            <TimetableCell fold={model.view === "week"} lessons={cell.map(lessonProps)} />
          ) : null;
        }}
      />
      {showExtras && (
        <PublishedExtraLessons
          rows={
            overview
              ? publishedExtras
              : scopedExtras.filter((row) => row.status === "cancelled" || failed)
          }
        />
      )}
    </div>
  );
}
