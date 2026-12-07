import type { ReactNode } from "react";
import type { usePersonalDay } from "../hooks/usePersonalDay";

import {
  AsyncList,
  Badge,
  BadgeGroup,
  ButtonLink,
  DataRow,
  DateBadge,
  EmptyState,
  Panel,
  PanelHeader,
  queryContent,
  Skeleton,
  timeLabel,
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
          Celý rozvrh
        </ButtonLink>
      }
    >
      {schedule.data && visibleLessons.length > 0 && scheduleDay !== day && (
        <BadgeGroup>
          <DateBadge value={scheduleDay} label="Datum výuky" />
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
            title="Žádná další výuka"
            description="Do konce dneška ani v následujících sedmi dnech nemáte naplánovanou další výuku."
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
                  <Badge kind="time">
                    {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
                  </Badge>
                ),
              },
              {
                key: "room",
                render: (lesson) => (
                  <Badge kind="room">
                    {lesson.room_code ?? lesson.room_name ?? "Učebna neuvedena"}
                  </Badge>
                ),
              },
              {
                key: "teacher",
                render: (lesson) => (
                  <Badge kind="person">{teacherSurname(lesson.teacher_name)}</Badge>
                ),
              },
              {
                key: "status",
                skeleton: false,
                render: (lesson) => (
                  <>
                    {lesson.change_type === "modified" && <Badge tone="info">Změna výuky</Badge>}
                    {lessonPhase(lesson.starts_at, lesson.ends_at, now) === "current" && (
                      <Badge tone="info">Právě probíhá</Badge>
                    )}
                    {lessonPhase(lesson.starts_at, lesson.ends_at, now) === "ended" && (
                      <Badge>Proběhlo</Badge>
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
