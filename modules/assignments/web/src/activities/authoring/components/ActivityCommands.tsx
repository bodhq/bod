import type { ActivityRead, ContextRead, LiveRead } from "@bod/api-client";

import {
  CommandForm,
  ErrorState,
  LoadingState,
  SettingsList,
  SwitchField,
  useTranslation,
} from "@bod/core";
import { TeachingContextForm } from "@bod/school";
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
  const actions = useActivityActions();
  return (
    <TeachingContextForm
      title={t("author.connect")}
      revision={activity.revision}
      groupIds={[activity.group_id]}
      subjectId={activity.subject_id}
      lessonLabel={t("host.lesson")}
      channelLabel={t("host.channel")}
      requiredMessage={t("author.chooseContext")}
      onClose={onClose}
      onSubmit={(body) => actions.context(activity.id, body)}
    >
      <p>{t("author.contextHint")}</p>
    </TeachingContextForm>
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
      presentation="dialog"
      recoverable
      title={t("publish")}
      feedback="published"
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
      presentation="dialog"
      recoverable
      title={t("author.startLive")}
      feedback={false}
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
        <SettingsList>
          <SwitchField
            label={t("author.leaderboard")}
            checked={options.leaderboard}
            onChange={(leaderboard) => set({ ...options, leaderboard })}
          />
          <SwitchField
            label={t("author.speed")}
            checked={options.speed}
            onChange={(speed) => set({ ...options, speed })}
          />
        </SettingsList>
      )}
      <p className="field-description">{t("author.gameNotGrade")}</p>
    </CommandForm>
  );
}
