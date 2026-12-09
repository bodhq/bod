import type { ReactNode } from "react";
import type { usePersonalDay } from "../hooks/usePersonalDay";

import {
  AsyncList,
  BadgeGroup,
  ButtonLink,
  DataRow,
  DateBadge,
  EmptyState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  queryContent,
  Skeleton,
  timeLabel,
  useTranslation as useModuleTranslation,
  ValueText,
} from "@bod/core";

import { useOverviewApis } from "../api";
import { lessonPhase } from "../day";

export function SchedulePanel({
  title,
  children,
  actions,
}: {
  title?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Panel className="ui-stack">
      <PanelHeader title={title ?? <Skeleton />} actions={actions} />
      {children}
    </Panel>
  );
}

export function PersonalSchedule({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  useModuleTranslation("application");
  const {
    timetable: { teacherSurname },
  } = useOverviewApis();
  const { day, now, can, schedule, scheduleDay, scheduleTitle, visibleLessons, studentQuery } =
    model;
  if (!can("timetable.read")) return null;
  return (
    <SchedulePanel
      title={scheduleTitle}
      actions={
        <ButtonLink href={`/app/timetable?den=${scheduleDay}&${studentQuery}`}>
          {moduleI18n.t("application:copy.fullTimetable")}
        </ButtonLink>
      }
    >
      {schedule.data && visibleLessons.length > 0 && scheduleDay !== day && (
        <BadgeGroup>
          <DateBadge value={scheduleDay} label={moduleI18n.t("application:copy.teachingDate")} />
        </BadgeGroup>
      )}
      <AsyncList
        state={queryContent(schedule, () => visibleLessons)}
        onRetry={() => schedule.refetch()}
        label={scheduleTitle}
        className="dashboard-list"
        getKey={(lesson) => `${lesson.timetable_entry_id}:${lesson.starts_at}`}
        empty={
          <EmptyState
            title={moduleI18n.t("application:copy.noUpcomingLessons")}
            description={moduleI18n.t("application:copy.youHaveNoFurtherLessonsScheduledToday")}
          />
        }
      >
        {(item) => (
          <DataRow
            value={item}
            title={(lesson) => lesson.subject_name}
            fields={[
              {
                key: "time",
                render: (lesson) => (
                  <ValueText>
                    {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
                  </ValueText>
                ),
              },
              {
                key: "room",
                render: (lesson) => (
                  <ValueText>
                    {lesson.room_code ??
                      lesson.room_name ??
                      moduleI18n.t("application:copy.roomNotSpecified")}
                  </ValueText>
                ),
              },
              {
                key: "teacher",
                render: (lesson) => <ValueText>{teacherSurname(lesson.teacher_name)}</ValueText>,
              },
              {
                key: "status",
                skeleton: false,
                render: (lesson) => (
                  <>
                    {lesson.change_type === "modified" && (
                      <ValueText tone="info">
                        {moduleI18n.t("application:copy.lessonChanged")}
                      </ValueText>
                    )}
                    {lessonPhase(lesson.starts_at, lesson.ends_at, now) === "current" && (
                      <ValueText tone="info">
                        {moduleI18n.t("application:copy.inProgress")}
                      </ValueText>
                    )}
                    {lessonPhase(lesson.starts_at, lesson.ends_at, now) === "ended" && (
                      <ValueText>{moduleI18n.t("application:copy.finished")}</ValueText>
                    )}
                  </>
                ),
              },
            ]}
          />
        )}
      </AsyncList>
    </SchedulePanel>
  );
}
