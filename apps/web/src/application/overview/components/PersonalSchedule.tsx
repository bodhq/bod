import type { usePersonalDay } from "../hooks/usePersonalDay";

import {
  Badge,
  BadgeGroup,
  ButtonLink,
  DateBadge,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  timeLabel,
} from "@bod/core";
import { teacherSurname } from "@bod/timetable";

import { lessonPhase } from "../day";

export function PersonalSchedule({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  const { day, now, can, schedule, scheduleDay, scheduleTitle, visibleLessons, studentQuery } =
    model;
  return (
    <>
      {can("timetable.read") && (
        <Panel className="ui-stack">
          <PanelHeader
            title={scheduleTitle}
            actions={
              <ButtonLink href={`/app/timetable?den=${scheduleDay}&${studentQuery}`}>
                Celý rozvrh
              </ButtonLink>
            }
          />
          {schedule.isPending ? (
            <LoadingState>Načítám rozvrh…</LoadingState>
          ) : schedule.isError ? (
            <ErrorState
              title="Rozvrh se nepodařilo načíst"
              error={schedule.error}
              onRetry={() => schedule.refetch()}
            />
          ) : !visibleLessons.length ? (
            <EmptyState
              title="Žádná další výuka"
              description="Do konce dneška ani v následujících sedmi dnech nemáte naplánovanou další výuku."
            />
          ) : (
            <>
              {scheduleDay !== day && (
                <BadgeGroup>
                  <DateBadge value={scheduleDay} label="Datum výuky" />
                </BadgeGroup>
              )}
              <ul className="dashboard-list" aria-label={scheduleTitle}>
                {visibleLessons.map((lesson) => (
                  <li
                    className="dashboard-row"
                    key={`${lesson.timetable_entry_id}:${lesson.starts_at}`}
                  >
                    <div className="dashboard-record">
                      <h3>{lesson.subject_name}</h3>
                      <BadgeGroup>
                        <Badge kind="time">
                          {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
                        </Badge>
                        <Badge kind="room">
                          {lesson.room_code ?? lesson.room_name ?? "Učebna neuvedena"}
                        </Badge>
                        <Badge kind="person">{teacherSurname(lesson.teacher_name)}</Badge>
                        {lesson.change_type === "modified" && (
                          <Badge tone="info">Změna výuky</Badge>
                        )}
                        {lessonPhase(lesson.starts_at, lesson.ends_at, now) === "current" && (
                          <Badge tone="info">Právě probíhá</Badge>
                        )}
                        {lessonPhase(lesson.starts_at, lesson.ends_at, now) === "ended" && (
                          <Badge>Proběhlo</Badge>
                        )}
                      </BadgeGroup>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      )}
    </>
  );
}
