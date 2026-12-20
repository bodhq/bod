import type { ChannelRead, ContextCreate, ScheduleLesson } from "@bod/api-client";
import type { ChannelChoiceProps, LessonChoiceProps } from "../context-choice-contracts";

import { CommandForm, DetailSection, useExtension, usePermissions } from "@bod/core";
import { type ComponentType, type ReactNode, useState } from "react";

export function useTeachingContextChoices() {
  const can = usePermissions();
  const lesson = useExtension<ComponentType<LessonChoiceProps>>("records.lesson-choice");
  const channel = useExtension<ComponentType<ChannelChoiceProps>>("records.channel-choice");
  const LessonChoice = can("timetable.read") ? lesson : undefined;
  const ChannelChoice = can("communication.use") ? channel : undefined;
  return { LessonChoice, ChannelChoice, available: !!(LessonChoice || ChannelChoice) };
}

export function TeachingContextForm({
  title,
  lessonLabel,
  channelLabel,
  submitLabel,
  requiredMessage,
  revision,
  children,
  onSubmit,
  onClose,
  ...filters
}: Pick<LessonChoiceProps, "groupIds" | "subjectId"> & {
  title: string;
  lessonLabel: string;
  channelLabel: string;
  submitLabel?: string;
  requiredMessage: string;
  revision: string;
  children: ReactNode;
  onClose: () => void;
  onSubmit: (body: Omit<ContextCreate, "command_id">) => Promise<unknown>;
}) {
  const { LessonChoice, ChannelChoice } = useTeachingContextChoices();
  const [initialRevision] = useState(revision);
  const [lesson, setLesson] = useState<ScheduleLesson | null>(null);
  const [channel, setChannel] = useState<ChannelRead | null>(null);
  return (
    <CommandForm
      recoverable
      title={title}
      values={{ lesson, channel }}
      onClose={onClose}
      disabled={!lesson && !channel}
      submitLabel={submitLabel}
      onSubmit={() => {
        if (!lesson && !channel) throw new Error(requiredMessage);
        const body: Omit<ContextCreate, "command_id"> = { expected_revision: initialRevision };
        if (lesson?.lesson_occurrence_id) body.lesson_occurrence_id = lesson.lesson_occurrence_id;
        else if (lesson) {
          body.timetable_entry_id = lesson.timetable_entry_id;
          body.scheduled_date = lesson.scheduled_date;
        }
        if (channel) body.channel_id = channel.id;
        return onSubmit(body);
      }}
    >
      {children}
      {LessonChoice && (
        <DetailSection title={lessonLabel}>
          <LessonChoice {...filters} value={lesson} onChange={setLesson} />
        </DetailSection>
      )}
      {ChannelChoice && (
        <DetailSection title={channelLabel}>
          <ChannelChoice {...filters} value={channel} onChange={setChannel} />
        </DetailSection>
      )}
    </CommandForm>
  );
}
