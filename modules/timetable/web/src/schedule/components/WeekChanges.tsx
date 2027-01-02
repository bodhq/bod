import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  Badge,
  dateLabel,
  ItemTitle,
  NavigationButton,
  Popover,
  SelectionButton,
  timeLabel,
  useTranslation,
  ValueText,
} from "@bod/core";
import { CalendarSync } from "lucide-react";

import { lessonChanges } from "../entities";

export function WeekChanges({
  lessons,
  onChoose,
}: {
  lessons?: ScheduleLesson[];
  onChoose?: (lesson: ScheduleLesson) => void;
}) {
  const { t } = useTranslation("timetable");

  const label = lessons ? t("board.weekChanges", { count: lessons.length }) : t("board.changes");
  const timing = (start: string, end: string) =>
    t("board.timing", { day: dateLabel(start), from: timeLabel(start), to: timeLabel(end) });
  return (
    <Popover
      className="schedule-options"
      lazy
      align="end"
      label={label}
      trigger={(props) => (
        <NavigationButton
          {...props}
          disabled={!lessons?.length || !onChoose}
          size="default"
          aria-description={label}
          title={label}
        >
          <CalendarSync size={18} />
          <span className="sr-only">{t("board.changes")}</span>
          <span aria-hidden="true" className="schedule-changes-label">
            {t("board.changes")}
          </span>
          <span className="schedule-changes-count">{lessons?.length}</span>
        </NavigationButton>
      )}
    >
      {(close) => (
        <section className="ui-stack" data-spacing="related">
          <ItemTitle group>{label}</ItemTitle>
          {lessons?.map((lesson) => {
            const { teacher, room, time } = lessonChanges(lesson);
            const cancelled = lesson.change_type === "cancelled";
            return (
              <SelectionButton
                key={`${lesson.timetable_entry_id}:${lesson.scheduled_date}`}
                variant="row"
                selected={false}
                onClick={() => {
                  close();
                  onChoose?.(lesson);
                }}
              >
                <span className="ui-stack" data-spacing="label">
                  <strong>
                    {lesson.subject_name}, {lesson.group_name}
                  </strong>
                  <span>{timing(lesson.starts_at, lesson.ends_at)}</span>
                  {cancelled ? (
                    <Badge kind="status" tone="warning">
                      {t("board.cancelled")}
                    </Badge>
                  ) : (
                    <>
                      {teacher && (
                        <ValueText tone="info">
                          {t("board.substituteName", { name: lesson.teacher_name })}
                        </ValueText>
                      )}
                      {room && (
                        <ValueText tone="info">
                          {t("board.newRoom", {
                            name: lesson.room_code || lesson.room_name || t("board.noRoom"),
                          })}
                        </ValueText>
                      )}
                      {time && (
                        <ValueText tone="info">
                          {t("board.previousTime", {
                            time: timing(lesson.original_starts_at, lesson.original_ends_at),
                          })}
                        </ValueText>
                      )}
                      {!teacher && !room && !time && !!lesson.change_type && (
                        <Badge kind="status" tone="info">
                          {t("board.change")}
                        </Badge>
                      )}
                      {!!lesson.unresolved_reasons.length && (
                        <Badge kind="status" tone="warning">
                          {t("copy.substitutionRequired")}
                        </Badge>
                      )}
                    </>
                  )}
                </span>
              </SelectionButton>
            );
          })}
        </section>
      )}
    </Popover>
  );
}
