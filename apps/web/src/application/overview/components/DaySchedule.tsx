import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ContentState } from "@bod/core";
import type { ReactNode } from "react";
import type { OverviewWeek } from "../hooks/useWeek";

import {
  AsyncList,
  dateLabel,
  ErrorState,
  formatLocale,
  NavigationButton,
  Panel,
  PanelHeader,
  Skeleton,
  schoolDay,
  timeLabel,
  useTranslation,
  ValueText,
} from "@bod/core";

import { lessonPhase } from "../day";
import { ScheduleRow } from "./OverviewList";
import { SchoolHours } from "./SchoolHours";
import { WeekChart, WeekPlaceholder } from "./WeekChart";

export interface DayLesson {
  id: string;
  title: string;
  starts: string;
  ends: string;
  room?: string | null;
  person?: string | null;
  changed?: boolean;
  extra?: boolean;
  recordStatus?: "signed" | "draft" | "missing";
  action?: ReactNode;
  source?: ScheduleLesson;
}

// pro hodiny jednoho dne, pro tydenni srovnani pouzij WeekChart.
export function DaySchedule({
  title,
  day,
  context,
  now,
  actions,
  timetable,
  schedule,
  student = "",
  state,
  issue,
  retry = () => {},
  summary,
  week,
}: {
  title: string;
  day?: string;
  context?: string;
  now?: number | null;
  actions?: ReactNode;
  timetable?: typeof import("@bod/timetable") | null;
  schedule?: ScheduleLesson[];
  student?: string;
  issue?: "extra" | "regular" | "journal";
  state: ContentState<readonly DayLesson[]>;
  retry?: () => unknown;
  summary?: ReactNode;
  week?: OverviewWeek;
}) {
  const { t, i18n } = useTranslation("overview");
  const lessons = state.status === "ready" ? state.data : [];
  const phase = (lesson: DayLesson) => lessonPhase(lesson.starts, lesson.ends, now ?? null);
  const isToday = now != null && day === schoolDay(new Date(now).toISOString());
  const next =
    !issue && now != null && isToday && !lessons.some((lesson) => phase(lesson) === "current")
      ? lessons.find((lesson) => phase(lesson) === "upcoming")?.starts
      : undefined;
  const nextDate = week?.dates.find(
    (date, index) => date > week.selected && (week.counts[index] ?? 0) > 0,
  );
  const date =
    day && !isToday
      ? new Intl.DateTimeFormat(formatLocale(i18n.language), {
          timeZone: "UTC",
          dateStyle: "full",
        }).format(new Date(`${day}T12:00:00Z`))
      : undefined;
  const caption = [context, date].filter(Boolean).join(", ");
  const showHours = !issue && lessons.length > 0;
  return (
    <Panel className="ui-stack overview-day" data-compact>
      <PanelHeader
        title={title}
        description={
          state.status === "loading" ? (
            <Skeleton className="overview-hours-placeholder" />
          ) : caption || showHours ? (
            <span className="overview-day-caption">
              {caption && <span>{caption}</span>}
              {showHours && <SchoolHours lessons={lessons} />}
            </span>
          ) : undefined
        }
        actionLayout="inline"
        actions={actions}
      />
      {state.status === "loading" ? (
        <WeekPlaceholder />
      ) : (
        !issue &&
        state.status === "ready" &&
        week?.counts.some(Boolean) && <WeekChart week={week} />
      )}
      {issue ? <ErrorState title={t(`day.error.${issue}`)} onRetry={retry} /> : null}
      <AsyncList
        state={state}
        onRetry={retry}
        getKey={(lesson) => lesson.id}
        className="ui-flat-list overview-schedule"
        label={title}
        empty={
          issue ? null : (
            <div className="ui-stack">
              <p className="overview-note">{t("day.empty")}</p>
              {week && nextDate && (
                <div className="page-actions">
                  <NavigationButton size="default" onClick={() => week.jump(nextDate)}>
                    {t("day.jump", { date: dateLabel(nextDate) })}
                  </NavigationButton>
                </div>
              )}
            </div>
          )
        }
      >
        {(item) => {
          if (item.status === "loading")
            return (
              <ScheduleRow leading={<Skeleton />} title={<Skeleton />} detail={<Skeleton />} />
            );
          const lesson = item.data;
          const current = phase(lesson) === "current";
          return (
            <ScheduleRow
              leading={
                <>
                  <time dateTime={lesson.starts}>{timeLabel(lesson.starts)}</time>
                  <span className="overview-time-separator">–</span>
                  <time dateTime={lesson.ends}>{timeLabel(lesson.ends)}</time>
                </>
              }
              open={
                timetable?.LessonPreview &&
                lesson.source &&
                schedule && (
                  <timetable.LessonPreview
                    className="overview-lesson-open"
                    label={t("day.details", {
                      subject: lesson.title,
                      time: timeLabel(lesson.starts),
                    })}
                    lesson={lesson.source}
                    student={student}
                    schedule={schedule}
                  />
                )
              }
              title={lesson.title}
              current={current}
              detail={
                <>
                  {lesson.person && <span>{lesson.person}</span>}
                  {lesson.room && (
                    <span className="overview-room">
                      <span className="sr-only">{t("day.room", { room: lesson.room })}</span>
                      <span aria-hidden="true">{lesson.room}</span>
                    </span>
                  )}
                  {current && <ValueText tone="info">{t("day.current")}</ValueText>}
                  {next === lesson.starts && <ValueText tone="info">{t("day.next")}</ValueText>}
                  {lesson.extra && <ValueText tone="info">{t("day.extra")}</ValueText>}
                  {lesson.changed && <ValueText tone="info">{t("day.changed")}</ValueText>}
                  {lesson.recordStatus && (
                    <ValueText>{t(`day.record.${lesson.recordStatus}`)}</ValueText>
                  )}
                </>
              }
              action={lesson.action}
            />
          );
        }}
      </AsyncList>
      {!issue && summary}
    </Panel>
  );
}
