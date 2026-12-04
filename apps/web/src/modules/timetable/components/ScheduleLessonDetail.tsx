"use client";

import type { LessonDetailProps } from "@/core/modules/contracts";

import { useLessonDetailExtension } from "@/core/modules/Extensions";
import { DateBadge } from "@/core/time/DateBadge";
import { timeLabel } from "@/core/time/school";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";

export function ScheduleLessonDetail(props: LessonDetailProps) {
  const Detail = useLessonDetailExtension();
  if (Detail) return <Detail {...props} />;
  const { lesson } = props;
  return (
    <div className="ui-stack">
      <BadgeGroup>
        <DateBadge value={lesson.starts_at} />
        <Badge kind="time">
          {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
        </Badge>
        <Badge kind="group">{lesson.group_name}</Badge>
        <Badge kind="person">{lesson.teacher_name}</Badge>
        {lesson.room_id && <Badge kind="room">{lesson.room_code ?? lesson.room_name}</Badge>}
        {lesson.change_type === "cancelled" && <Badge tone="warning">Zrušená výuka</Badge>}
        {lesson.change_type === "modified" && <Badge tone="info">Změna výuky</Badge>}
      </BadgeGroup>
      <p>{lesson.subject_name}</p>
    </div>
  );
}
