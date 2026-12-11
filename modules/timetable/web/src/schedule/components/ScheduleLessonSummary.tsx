import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import {
  Badge,
  BadgeGroup,
  DateText,
  DetailList,
  timeLabel,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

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
            <Badge kind="status" tone="warning">
              {t("detail.cancelled")}
            </Badge>
          )}
          {lesson.change_type === "modified" && (
            <Badge kind="status" tone="info">
              {t("detail.modified")}
            </Badge>
          )}
          {status}
        </BadgeGroup>
      )}
      <DetailList
        items={[
          {
            key: "when",
            label: t("detail.when"),
            value: (
              <ValueGroup>
                <DateText value={lesson.starts_at} />
                <ValueText>
                  {timeLabel(lesson.starts_at)}
                  {"–"}
                  {timeLabel(lesson.ends_at)}
                </ValueText>
              </ValueGroup>
            ),
          },
          {
            key: "group",
            label: t("detail.group"),
            value: <ValueText>{lesson.group_name}</ValueText>,
          },
          {
            key: "teacher",
            label: t("detail.teacher"),
            value: <ValueText>{lesson.teacher_name}</ValueText>,
          },
          {
            key: "room",
            label: t("detail.room"),
            value: (
              <ValueText>{lesson.room_code ?? lesson.room_name ?? t("detail.noRoom")}</ValueText>
            ),
          },
        ]}
      />
    </div>
  );
}
