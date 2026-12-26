import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ContentState } from "@bod/core";
import type { ReactNode } from "react";
import type { OverviewWeek } from "../hooks/useWeek";

import {
  AsyncList,
  DisclosureButton,
  dateLabel,
  ErrorState,
  formatLocale,
  NavigationButton,
  Panel,
  PanelHeader,
  Skeleton,
  Stack,
  schoolDay,
  timeLabel,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useId } from "react";

import { type DayLesson, useDayLessons } from "../hooks/useDayLessons";
import { ScheduleRow } from "./OverviewList";
import { SchoolHours } from "./SchoolHours";
import { WeekChart, WeekPlaceholder } from "./WeekChart";

type DayScheduleProps = {
  title: string;
  day?: string;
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
};

// pro hodiny jednoho dne, pro tydenni srovnani pouzij WeekChart.
export function DaySchedule({
  title,
  day,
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
}: DayScheduleProps) {
  const { t, i18n } = useTranslation("overview");
  const lessons = state.status === "ready" ? state.data : [];
  const isToday = now != null && day === schoolDay(new Date(now).toISOString());
  const date =
    day && !isToday
      ? new Intl.DateTimeFormat(formatLocale(i18n.language), {
          timeZone: "UTC",
          dateStyle: "full",
        }).format(new Date(`${day}T12:00:00Z`))
      : undefined;
  const showHours = !issue && lessons.length > 0;
  return (
    <Panel className="ui-stack overview-day" data-compact>
      <PanelHeader
        title={title}
        description={
          state.status === "loading" ? (
            <Skeleton className="overview-hours-placeholder" />
          ) : date || showHours ? (
            <span className="overview-day-caption">
              {date && <span>{date}</span>}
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
      <DayLessons
        key={JSON.stringify([student, day, state.status, isToday])}
        title={title}
        state={state}
        now={isToday ? now : null}
        issue={issue}
        retry={retry}
        timetable={timetable}
        schedule={schedule}
        student={student}
        week={week}
      />
      {!issue && summary}
    </Panel>
  );
}

function DayLessons({
  title,
  state,
  now,
  issue,
  retry = () => {},
  timetable,
  schedule,
  student = "",
  week,
}: Omit<DayScheduleProps, "day" | "actions" | "summary">) {
  const { t } = useTranslation("overview");
  const listId = useId();
  const { expanded, toggle, earlier, missing, drafts, current, next, visible } = useDayLessons(
    state,
    now ?? null,
    !!issue,
  );
  const nextDate = week?.dates.find(
    (date, index) => date > week.selected && (week.counts[index] ?? 0) > 0,
  );

  return (
    <>
      {earlier > 0 && (
        <DisclosureButton expanded={expanded} controls={listId} onClick={toggle}>
          <span className="overview-row-detail">
            <ValueText emphasis>{t("day.earlier", { count: earlier })}</ValueText>{" "}
            {missing > 0 && (
              <ValueText tone="warning">{t("day.missing", { count: missing })}</ValueText>
            )}{" "}
            {drafts > 0 && <ValueText>{t("day.drafts", { count: drafts })}</ValueText>}
          </span>
        </DisclosureButton>
      )}
      <div id={listId}>
        <AsyncList
          state={visible}
          onRetry={retry}
          getKey={(lesson) => lesson.id}
          className="ui-flat-list overview-schedule"
          label={title}
          empty={
            issue ? null : (
              <Stack>
                <p className="overview-note">{t("day.empty")}</p>
                {week && nextDate && (
                  <div className="page-actions">
                    <NavigationButton size="default" onClick={() => week.jump(nextDate)}>
                      {t("day.jump", { date: dateLabel(nextDate) })}
                    </NavigationButton>
                  </div>
                )}
              </Stack>
            )
          }
        >
          {(item) => {
            if (item.status === "loading")
              return (
                <ScheduleRow leading={<Skeleton />} title={<Skeleton />} detail={<Skeleton />} />
              );
            const lesson = item.data;
            const inProgress = current(lesson);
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
                current={inProgress}
                upcoming={next === lesson.starts}
                detail={
                  <>
                    {lesson.person && <span>{lesson.person}</span>}
                    {lesson.room && (
                      <span className="overview-room">
                        <span className="sr-only">{t("day.room", { room: lesson.room })}</span>
                        <span aria-hidden="true">{lesson.room}</span>
                      </span>
                    )}
                    {inProgress && <ValueText emphasis>{t("day.current")}</ValueText>}
                    {next === lesson.starts && <ValueText emphasis>{t("day.next")}</ValueText>}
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
      </div>
    </>
  );
}
