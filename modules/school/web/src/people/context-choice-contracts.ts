import type { ChannelRead, ScheduleLesson } from "@bod/api-client";

export interface LessonChoiceProps {
  groupIds?: readonly string[];
  subjectId?: string;
  value: ScheduleLesson | null;
  onChange: (value: ScheduleLesson | null) => void;
}

export interface ChannelChoiceProps {
  writable?: boolean;
  groupIds?: readonly string[];
  subjectId?: string;
  value: ChannelRead | null;
  onChange: (value: ChannelRead | null) => void;
}
