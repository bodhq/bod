import type {
  ActivityRead,
  ChannelRead,
  ContextRead,
  LiveRead,
  ScheduleLesson,
} from "@bod/api-client";
import type { ChannelChoiceProps, LessonChoiceProps } from "@bod/school";
import type { ComponentType } from "react";

import {
  Checkbox,
  CommandForm,
  DetailSection,
  ErrorState,
  LoadingState,
  useExtension,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { activityQueries, useActivityActions } from "../../api";

export function ActivityContextEditor({
  activity,
  onClose,
}: {
  activity: ActivityRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const actions = useActivityActions();
  const LessonChoice = useExtension<ComponentType<LessonChoiceProps>>("records.lesson-choice");
  const ChannelChoice = useExtension<ComponentType<ChannelChoiceProps>>("records.channel-choice");
  const [revision] = useState(activity.revision);
  const [lesson, setLesson] = useState<ScheduleLesson | null>(null);
  const [channel, setChannel] = useState<ChannelRead | null>(null);
  return (
    <CommandForm
      recoverable
      title={t("author.connect")}
      values={{ lesson, channel }}
      onClose={onClose}
      disabled={!lesson && !channel}
      onSubmit={() => {
        if (!lesson && !channel) throw new Error(t("author.chooseContext"));
        return actions.context(activity.id, {
          expected_revision: revision,
          ...(lesson
            ? lesson.lesson_occurrence_id
              ? { lesson_occurrence_id: lesson.lesson_occurrence_id }
              : {
                  timetable_entry_id: lesson.timetable_entry_id,
                  scheduled_date: lesson.scheduled_date,
                }
            : {}),
          ...(channel ? { channel_id: channel.id } : {}),
        });
      }}
    >
      <p>{t("author.contextHint")}</p>
      {LessonChoice && can("timetable.read") && (
        <DetailSection title={t("host.lesson")}>
          <LessonChoice
            groupIds={[activity.group_id]}
            subjectId={activity.subject_id}
            value={lesson}
            onChange={setLesson}
          />
        </DetailSection>
      )}
      {ChannelChoice && can("communication.use") && (
        <DetailSection title={t("host.channel")}>
          <ChannelChoice
            groupIds={[activity.group_id]}
            subjectId={activity.subject_id}
            value={channel}
            onChange={setChannel}
          />
        </DetailSection>
      )}
    </CommandForm>
  );
}

export function PublishActivity({
  activity,
  onClose,
  onSaved,
}: {
  activity: ActivityRead;
  onClose: () => void;
  onSaved: (record: ActivityRead) => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useActivityActions();
  const [original] = useState(activity);
  return (
    <CommandForm
      recoverable
      title={t("publish")}
      submitLabel={t("publish")}
      values={original.id}
      onClose={onClose}
      onSaved={(result) => onSaved(result as ActivityRead)}
      onSubmit={() => actions.publish(original.id, original.revision)}
    >
      <p>{original.title}</p>
      <p>{t("author.publishHint")}</p>
    </CommandForm>
  );
}

export function StartLive({
  activity,
  onClose,
  onStarted,
}: {
  activity: ActivityRead;
  onClose: () => void;
  onStarted: (id: string) => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useActivityActions();
  const context = useQuery(activityQueries.context(activity.id));
  const [options, set] = useState({ leaderboard: false, speed: false });
  return (
    <CommandForm
      recoverable
      title={t("author.startLive")}
      submitLabel={t("author.startLive")}
      values={options}
      onClose={onClose}
      disabled={!context.isSuccess || !!context.error}
      onSaved={(result) => onStarted((result as LiveRead).id)}
      onSubmit={() => {
        const link: ContextRead | null = context.data ?? null;
        return actions.createLive({
          version_id: activity.id,
          lesson_occurrence_id: link?.lesson_occurrence_id ?? null,
          channel_id: link?.channel_id ?? null,
          show_leaderboard: activity.kind === "quiz" && options.leaderboard,
          score_speed: activity.kind === "quiz" && options.speed,
        });
      }}
    >
      <p>{activity.title}</p>
      <p>{t("author.liveHint")}</p>
      {context.isPending ? (
        <LoadingState />
      ) : context.error ? (
        <ErrorState error={context.error} onRetry={() => context.refetch()} />
      ) : (
        !context.data && <p>{t("author.codeOnly")}</p>
      )}
      {activity.kind === "quiz" && (
        <>
          <Checkbox
            label={t("author.leaderboard")}
            checked={options.leaderboard}
            onChange={(event) => set({ ...options, leaderboard: event.target.checked })}
          />
          <Checkbox
            label={t("author.speed")}
            checked={options.speed}
            onChange={(event) => set({ ...options, speed: event.target.checked })}
          />
        </>
      )}
      <p>{t("author.gameNotGrade")}</p>
    </CommandForm>
  );
}
