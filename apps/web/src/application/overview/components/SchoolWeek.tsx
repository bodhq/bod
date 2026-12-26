import type { ExtraPublicRead, ScheduleLesson } from "@bod/api-client/types.gen";
import type { OverviewWeek } from "../hooks/useWeek";

import {
  addDays,
  dateLabel,
  ErrorState,
  NavigationButton,
  Panel,
  PanelHeader,
  SectionLink,
  timeLabel,
  usePermissions,
  useSchoolDay,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { useOverviewApis } from "../api";
import { bySchoolDay } from "../day";
import { useExtraLessons } from "../hooks/useDaySchedule";
import { useWeek } from "../hooks/useWeek";
import { Metrics } from "./Metrics";
import { OverviewLink, OverviewList } from "./OverviewList";
import { WeekChart, WeekPlaceholder } from "./WeekChart";

type SchoolLesson = ScheduleLesson | ExtraPublicRead;

function activeLesson(lesson: SchoolLesson) {
  return ("status" in lesson ? lesson.status : lesson.change_type) !== "cancelled";
}

export function SchoolWeek() {
  const { timetable } = useOverviewApis();
  const { day } = useSchoolDay();
  const { t } = useTranslation("overview");
  const can = usePermissions();
  const enabled =
    !!timetable && can("timetable.read") && (can("timetable.edit") || can("timetable.substitute"));
  const to = addDays(day, 7);
  const extra = useExtraLessons(day, to, enabled);
  const schedule = useQuery({
    ...(timetable?.timetableQueries.week(day, to, "", true) ?? {
      queryKey: ["overview", "no-timetable"],
    }),
    enabled,
    staleTime: 30000,
  });
  const days = useMemo(
    () => bySchoolDay([...(schedule.data ?? []), ...(extra.data ?? [])]),
    [schedule.data, extra.data],
  );
  const dates = [...days.keys()].sort();
  const first = dates.find((date) => days.get(date)?.some(activeLesson)) ?? dates[0];
  const week = useWeek(day, first ?? day);
  const pending = dates.filter(
    (date) =>
      date !== week.selected &&
      days.get(date)?.some((lesson) => activeLesson(lesson) && !!lesson.unresolved_reasons?.length),
  );
  const review = pending.find((date) => date > week.selected) ?? pending[0];
  const counts = week.dates.map((date) => days.get(date)?.filter(activeLesson).length ?? 0);
  return (
    <Panel className="ui-stack" data-compact>
      <PanelHeader
        title={t("week.title")}
        description={t("week.range", { start: dateLabel(day), end: dateLabel(addDays(day, 6)) })}
        actionLayout="inline"
        actions={
          <SectionLink href={`/app/timetable?den=${week.selected}`}>
            {t("day.timetable")}
          </SectionLink>
        }
      />
      {schedule.isPending || extra.isPending ? (
        <WeekPlaceholder />
      ) : schedule.isError ? (
        <ErrorState error={schedule.error} onRetry={schedule.refetch} />
      ) : extra.isError ? (
        <ErrorState title={t("day.error.extra")} onRetry={extra.refetch} />
      ) : days.size ? (
        <SchoolWeekContent
          selected={days.get(week.selected) ?? []}
          week={{ ...week, counts }}
          substitute={can("timetable.substitute")}
        />
      ) : (
        <p className="overview-note">{t("week.empty")}</p>
      )}
      {schedule.isSuccess && extra.isSuccess && review && can("timetable.substitute") && (
        <div>
          <NavigationButton size="default" onClick={() => week.jump(review)}>
            {t("week.review", { date: dateLabel(review) })}
          </NavigationButton>
        </div>
      )}
    </Panel>
  );
}

export function SchoolWeekContent({
  selected,
  week,
  substitute,
}: {
  selected: SchoolLesson[];
  week: OverviewWeek;
  substitute: boolean;
}) {
  const { t } = useTranslation("overview");
  const active = selected.filter(activeLesson);
  const unresolved = active.filter((lesson) => !!lesson.unresolved_reasons?.length);
  const changes = `/app/timetable?view=changes&changesTab=lessons&changesFrom=${week.selected}`;
  return (
    <>
      <WeekChart week={week} />
      <div className="overview-period">
        <h3>{dateLabel(week.selected)}</h3>
        {substitute && <SectionLink href={changes}>{t("week.substitutions")}</SectionLink>}
      </div>
      <Metrics
        items={[
          { key: "lessons", label: t("week.lessons"), value: active.length },
          {
            key: "modified",
            label: t("week.modified"),
            value: active.filter((item) => "change_type" in item && item.change_type === "modified")
              .length,
          },
          { key: "cancelled", label: t("week.cancelled"), value: selected.length - active.length },
          { key: "unresolved", label: t("week.unresolved"), value: unresolved.length },
        ]}
      />
      {substitute && unresolved.length > 0 && (
        <OverviewList>
          {unresolved.slice(0, 3).map((lesson) => {
            const key =
              "id" in lesson
                ? `extra:${lesson.id}`
                : `${lesson.timetable_entry_id}:${lesson.scheduled_date}`;
            return (
              <OverviewLink
                key={key}
                title={lesson.subject_name}
                detail={
                  <>
                    <time dateTime={lesson.starts_at}>{timeLabel(lesson.starts_at)}</time>
                    <span>{lesson.group_name}</span>
                    <span>{lesson.teacher_name}</span>
                  </>
                }
                label={t("id" in lesson ? "day.timetable" : "week.resolve")}
                href={
                  "id" in lesson
                    ? `/app/timetable?den=${week.selected}&scheduleFor=${encodeURIComponent(`group:${lesson.group_id}`)}`
                    : `${changes}&focusLesson=${encodeURIComponent(key)}`
                }
              />
            );
          })}
        </OverviewList>
      )}
    </>
  );
}
