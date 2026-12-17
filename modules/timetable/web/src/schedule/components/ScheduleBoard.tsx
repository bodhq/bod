import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { useScheduleWorkspace } from "../hooks/useScheduleWorkspace";

import {
  addDays,
  dateLabel,
  EmptyState,
  ErrorState,
  NavigationButton,
  personIdFor,
  rowLabel,
  schoolDay,
  timeLabel,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { ChildPicker, schoolRole } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { ReadGrantsButton } from "../../access/views/ReadGrants";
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
import { loadingPeriods, scheduleDays, schedulePeriods } from "../../grid/schedule-periods";
import { AssignmentRequestsButton } from "../../preparation/assignment-requests/views/AssignmentRequests";
import { PublishedExtraLessons } from "../../substitution/extra/components/PublishedExtraLessons";
import { getLunchIntervals } from "../api";
import {
  commonClassLabel,
  indexSchedule,
  lessonChanges,
  matchingLesson,
  normalize,
  useScheduleEntities,
} from "../entities";
import { RetiredLessonsButton } from "../history/components/RetiredLessons";
import "../workspace.css";
import { LessonContext } from "./LessonContext";
import { ScheduleLunch, scheduleLunchIntervals } from "./ScheduleLunch";
import { ScheduleToolbar } from "./ScheduleToolbar";
import { WeekChanges } from "./WeekChanges";

const empty: ScheduleLesson[] = [];
const lessonKey = (lesson: ScheduleLesson) =>
  `${lesson.timetable_entry_id}:${lesson.scheduled_date}`;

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
  const [filter, setFilter] = useState({ term: "", changes: false });
  const overview = can("timetable.edit") || can("timetable.substitute");
  const teacher = schoolRole(user) === "teacher" ? personIdFor(user) : undefined;
  const locale = i18n.resolvedLanguage ?? "cs";
  const lessons = query.data ?? empty;
  const authorized = !parent || !!student;
  const publication = usePublishedTemplate(
    { from: start, studentId: student },
    regular && authorized,
    7,
  );
  const entities = useScheduleEntities(
    lessons,
    overview,
    personIdFor(user) ?? "",
    locale,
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
    queryKey: [...workspaceKey, "schedule-lunch", start, student],
    queryFn: ({ signal }) => getLunchIntervals(start, end, student, signal),
    enabled: authorized && !regular,
    staleTime: 30000,
  });
  const lunchScope = overview ? scope : teacher ? `teacher:${teacher}` : "";
  const childProblem =
    parent && !children.isPending && (children.isError || !children.data?.length);
  const pending =
    !childProblem &&
    (!authorized ||
      query.isLoading ||
      (regular ? published.query.isPending : bellSchedule.isPending));
  const error = query.error ?? (regular ? published.query.error : bellSchedule.error);
  const failed = !!error && (!query.data || (regular ? !published.query.data : !bellSchedule.data));
  const retry = () => {
    void query.refetch();
    void (regular ? published.query : bellSchedule).refetch();
  };
  const { dates, teachingDates, rows } = useMemo(
    () => indexSchedule(visible, locale),
    [visible, locale],
  );
  const realSlots = useMemo(
    () => schedulePeriods(visible, bellSchedule.data ?? []),
    [visible, bellSchedule.data],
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
      : pending && !periods.length
        ? loadingPeriods
        : periods;
  const weekend = regular
    ? sheet?.days.length === 7
    : [addDays(start, 5), addDays(start, 6)].some((date) => date === day || dates.has(date));
  const days = useMemo(
    () => scheduleDays(start, locale, weekend, regular),
    [start, locale, weekend, regular],
  );
  const root = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<ScheduleLesson>();
  const changes = useMemo(
    () =>
      visible
        .filter((lesson) => matchingLesson(lesson, "", true))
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
  const search = normalize(filter.term);
  const matches = useMemo(
    () => new Set(visible.filter((item) => matchingLesson(item, search, filter.changes))),
    [visible, search, filter.changes],
  );
  const lastMatch = useRef<{ filter: typeof filter; id: string } | null>(null);
  const showMatch = (direction: 1 | -1) => {
    const ordered = [...matches].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    if (!ordered.length) return;
    const previous = lastMatch.current;
    const index =
      previous?.filter === filter
        ? ordered.findIndex((lesson) => lessonKey(lesson) === previous.id)
        : -1;
    const startIndex = index < 0 ? (direction === 1 ? -1 : 0) : index;
    const lesson = ordered[(startIndex + direction + ordered.length) % ordered.length];
    if (!lesson) return;
    lastMatch.current = { filter, id: lessonKey(lesson) };
    setTarget(lesson);
    setDay(schoolDay(lesson.starts_at), { scheduleView: "day" });
  };
  const personalClass = useMemo(() => {
    if (overview || (!parent && schoolRole(user) !== "student")) return;
    return commonClassLabel(lessons);
  }, [lessons, overview, parent, user]);
  const className = selected?.kind === "class" ? selected.name : personalClass;
  const lessonProps = (lesson: ScheduleLesson): CellLesson => {
    const id = lessonKey(lesson);
    const changes = lessonChanges(lesson);
    const status =
      lesson.change_type === "modified"
        ? t(
            changes.teacher
              ? "board.teacherChange"
              : changes.room
                ? "board.roomChange"
                : changes.time
                  ? "board.timeChange"
                  : "board.change",
          )
        : undefined;
    return {
      id,
      subjectId: lesson.subject_id,
      title: lesson.subject_name,
      code: lesson.subject_code,
      group: lesson.group_name,
      groupLabel: selected?.kind === "group" ? "" : classGroupLabel(lesson.group_name, className),
      teacher:
        scope === `teacher:${lesson.teacher_id}` || (!overview && teacher === lesson.teacher_id)
          ? undefined
          : lesson.teacher_name,
      room:
        selected?.kind === "room"
          ? undefined
          : (lesson.room_code ?? lesson.room_name ?? t("board.noRoom")),
      cancelled: lesson.change_type === "cancelled",
      status,
      dimmed: !matches.has(lesson),
      description: t("board.timing", {
        day: dateLabel(lesson.starts_at),
        from: timeLabel(lesson.starts_at),
        to: timeLabel(lesson.ends_at),
      }),
      warning: lesson.unresolved_reasons.length ? t("copy.substitutionRequired") : undefined,
      detail: (
        <LessonContext lesson={lesson} student={student} schedule={lessons} model={entities} />
      ),
    };
  };
  const title = [
    name,
    t(regular ? "board.regular" : "board.actual"),
    `${dateLabel(start)} – ${dateLabel(addDays(start, 6))}`,
  ]
    .filter(Boolean)
    .join(", ");
  const nextDay =
    !regular &&
    !dates.has(day) &&
    days.find((candidate) => candidate.id > day && teachingDates.has(candidate.id));
  const nextLabel = nextDay
    ? t("board.nextTeachingDay", {
        day: nextDay.label,
        date: nextDay.detail ?? dateLabel(nextDay.id),
      })
    : "";
  const canExport = authorized && !pending && !failed && !entities.unavailable;
  const info = childProblem ? (
    <ChildPicker value={student} onChange={setStudent} query={children} />
  ) : error ? (
    <ErrorState title={t("copy.couldNotLoadTheTimetable")} error={error} onRetry={retry} />
  ) : pending ? null : entities.unavailable ? (
    <EmptyState title={t("board.missing")} />
  ) : regular ? (
    !published.ready ? (
      <EmptyState title={t("board.noPublished")} />
    ) : null
  ) : !visible.length ? (
    <p className="schedule-empty" role="status">
      {t(slots.length || lessons.length ? "board.empty" : "board.unavailable")}
    </p>
  ) : null;
  return (
    <div ref={root} className="timetable-workspace">
      <TimetableGrid
        workspace
        corner={personalClass}
        dated={!regular}
        pending={pending}
        perspective={[scope, regular, published.week, template?.version.id].join(":")}
        label={title}
        days={days}
        periods={slots}
        feedback={info}
        dayOffAction={
          nextDay && (
            <NavigationButton
              size="default"
              aria-label={nextLabel}
              onClick={() => setDay(nextDay.id)}
            >
              {nextLabel}
            </NavigationButton>
          )
        }
        selectedDay={day}
        onDayChange={setDay}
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
                  <ChildPicker value={student} onChange={setStudent} query={children} />
                ) : undefined
              }
              entity={overview ? entities : undefined}
              regular={regular}
              onVariant={setRegular}
              filter={filter}
              onFilter={setFilter}
              matches={matches.size}
              onMatch={showMatch}
              total={visible.length}
              changes={
                !regular &&
                !pending &&
                !error &&
                !childProblem && (
                  <WeekChanges
                    lessons={changes}
                    onChoose={(lesson) => {
                      setTarget(lesson);
                      setFilter({ term: "", changes: false });
                      setDay(schoolDay(lesson.starts_at), { scheduleView: "day" });
                    }}
                  />
                )
              }
              printAction={
                canExport && (
                  <ReadPermanentExport
                    {...selection}
                    name={selected?.name ?? personalName}
                    className={className}
                    initialVersion={regular ? template?.version.id : undefined}
                    initialWeek={regular ? published.week : undefined}
                  />
                )
              }
              actions={
                <>
                  {authorized && (
                    <RetiredLessonsButton key={start + student} from={start} studentId={student} />
                  )}
                  <ReadGrantsButton />
                  <AssignmentRequestsButton />
                  {canExport && !regular && (
                    <ScheduleExports
                      from={start}
                      studentId={student}
                      lessons={visible}
                      pending={pending}
                      title={title}
                    />
                  )}
                </>
              }
            />
            {regular && template && (
              <div className="schedule-tools-extra">
                <PublishedControls model={published} />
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
              </div>
            )}
          </>
        )}
        renderDaySummary={
          regular || entities.unavailable
            ? undefined
            : (row) => {
                const intervals = scheduleLunchIntervals(lunch.data ?? [], row.id, lunchScope);
                return intervals.length ? <ScheduleLunch intervals={intervals} /> : null;
              }
        }
        footer={
          !regular && lunch.isError ? (
            <ErrorState error={lunch.error} onRetry={lunch.refetch} />
          ) : null
        }
        renderCell={(row, slot) => {
          if (pending) return <TimetableLesson pending title="" />;
          if (regular) {
            const cell =
              sheet?.days[days.findIndex((date) => date.id === row.id)]?.cells[
                periods.indexOf(slot)
              ];
            return cell?.length ? (
              <TimetableCell
                lessons={cell.map((item) => ({
                  id: item.id,
                  subjectId: item.subjectId,
                  title: item.subject,
                  code: item.code,
                  group: item.group,
                  groupLabel: classGroupLabel(item.group, className),
                  teacher:
                    selected?.kind === "teacher" || (!overview && teacher === item.teacherId)
                      ? undefined
                      : item.teacher,
                  room: selected?.kind === "room" ? undefined : (item.room ?? t("board.noRoom")),
                  status: item.weekCodes.join(", "),
                }))}
              />
            ) : null;
          }
          const cell = rows.get(`${row.id}:${slot.id}`);
          return cell?.length ? <TimetableCell lessons={cell.map(lessonProps)} /> : null;
        }}
      />
      {authorized && !regular && <PublishedExtraLessons from={start} studentId={student} />}
    </div>
  );
}
