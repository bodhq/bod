import type { ScheduleLesson } from "@bod/api-client/types.gen";

import { DateText, timeLabel, ValueGroup, ValueText } from "@bod/core";

export function RequestLessonTime({
  lesson,
  showDate = false,
}: {
  lesson: ScheduleLesson;
  showDate?: boolean;
}) {
  return (
    <ValueGroup className="panel-description">
      {showDate && <DateText value={lesson.starts_at} />}
      <ValueText>
        {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
      </ValueText>
      <ValueText>{lesson.group_name}</ValueText>
      {(lesson.room_code || lesson.room_name) && (
        <ValueText>{lesson.room_code ?? lesson.room_name}</ValueText>
      )}
    </ValueGroup>
  );
}
