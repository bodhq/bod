import type { ExtraPublicRead, ScheduleLesson } from "@bod/api-client/types.gen";
import type { OverviewWeek } from "../hooks/useWeek";

import {
  addDays,
  dateLabel,
  ErrorState,
  ItemTitle,
  NavigationButton,
  Panel,
  PanelHeader,
  SectionLink,
  timeLabel,
  usePermissions,
  useSchoolDay,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { useModuleLink } from "../../hooks/useModuleLink";
import { useOverviewApis } from "../api";
import { bySchoolDay } from "../day";
import { useExtraLessons } from "../hooks/useDaySchedule";
import { useWeek } from "../hooks/useWeek";
import { OverviewLink, OverviewList } from "./OverviewList";
import { WeekChart, WeekPlaceholder } from "./WeekChart";

type SchoolLesson = ScheduleLesson | ExtraPublicRead;

function isExtraLesson(lesson: SchoolLesson): lesson is ExtraPublicRead {
  return "status" in lesson;
}

function activeLesson(lesson: SchoolLesson) {
  return (isExtraLesson(lesson) ? lesson.status : lesson.change_type) !== "cancelled";
}

export function SchoolWeek() {
  const { timetable } = useOverviewApis();
  const { day } = useSchoolDay();
  const link = useModuleLink();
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
    <Panel surface="card" stack="compact">
      <PanelHeader
        title={t("week.title")}
        description={t("week.range", { start: dateLabel(day), end: dateLabel(addDays(day, 6)) })}
        actionLayout="inline"
        actions={
          <SectionLink href={link("timetable", `den=${week.selected}`)}>
            {t("day.timetable")}
          </SectionLink>
        }
      />
      {schedule.isPending || extra.isPending ? (
        <WeekPlaceholder chart />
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
  const link = useModuleLink();
  const { t } = useTranslation("overview");
  const active = selected.filter(activeLesson);
  const unresolved = active.filter((lesson) => !!lesson.unresolved_reasons?.length);
  const modified = active.filter(
    (item) => "change_type" in item && item.change_type === "modified",
  ).length;
  const extra = active.filter(isExtraLesson).length;
  const cancelled = selected.length - active.length;
  const changes = link("timetable", `view=changes&changesTab=lessons&changesFrom=${week.selected}`);
  return (
    <>
      <WeekChart week={week} chart />
      <div className="overview-period">
        <ItemTitle>{dateLabel(week.selected)}</ItemTitle>
        {substitute && <SectionLink href={changes}>{t("week.substitutions")}</SectionLink>}
      </div>
      <div className="overview-row-detail" aria-live="polite">
        <ValueText emphasis>{t("week.count", { count: active.length })}</ValueText>
        {unresolved.length > 0 && (
          <ValueText tone="warning">{t("week.unresolved", { count: unresolved.length })}</ValueText>
        )}
        {extra > 0 && <ValueText>{t("week.extra", { count: extra })}</ValueText>}
        {modified > 0 && <ValueText>{t("week.modified", { count: modified })}</ValueText>}
        {cancelled > 0 && <ValueText>{t("week.cancelled", { count: cancelled })}</ValueText>}
        {!extra && !modified && !cancelled && !unresolved.length && (
          <ValueText>{t(active.length ? "week.unchanged" : "week.free")}</ValueText>
        )}
      </div>
      {substitute && unresolved.length > 0 && (
        <OverviewList>
          {unresolved.slice(0, 3).map((lesson) => {
            const key = isExtraLesson(lesson)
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
                label={t(isExtraLesson(lesson) ? "day.timetable" : "week.resolve")}
                href={
                  isExtraLesson(lesson)
                    ? link(
                        "timetable",
                        `den=${week.selected}&scheduleFor=${encodeURIComponent(`group:${lesson.group_id}`)}`,
                      )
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
