import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import { Badge, BadgeGroup, DateBadge, DetailList, timeLabel, useTranslation } from "@bod/core";

export function ScheduleLessonSummary({
  lesson,
  status,
}: {
  lesson: ScheduleLesson;
  status?: ReactNode;
}) {
  const { t } = useTranslation("timetable");
  return (
    <div className="ui-stack">
      {(status || lesson.change_type) && (
        <BadgeGroup>
          {lesson.change_type === "cancelled" && (
            <Badge tone="warning">{t("detail.cancelled")}</Badge>
          )}
          {lesson.change_type === "modified" && <Badge tone="info">{t("detail.modified")}</Badge>}
          {status}
        </BadgeGroup>
      )}
      <DetailList
        items={[
          {
            key: "when",
            label: t("detail.when"),
            value: (
              <BadgeGroup>
                <DateBadge value={lesson.starts_at} variant="plain" />
                <Badge kind="time" variant="plain">
                  {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
                </Badge>
              </BadgeGroup>
            ),
          },
          {
            key: "group",
            label: t("detail.group"),
            value: (
              <Badge kind="group" variant="plain">
                {lesson.group_name}
              </Badge>
            ),
          },
          {
            key: "teacher",
            label: t("detail.teacher"),
            value: (
              <Badge kind="person" variant="plain">
                {lesson.teacher_name}
              </Badge>
            ),
          },
          {
            key: "room",
            label: t("detail.room"),
            value: (
              <Badge kind="room" variant="plain">
                {lesson.room_code ?? lesson.room_name ?? t("detail.noRoom")}
              </Badge>
            ),
          },
        ]}
      />
    </div>
  );
}
