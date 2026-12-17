import type { AssignmentRead, ChannelRead, ScheduleLesson } from "@bod/api-client";
import type { ChannelChoiceProps, LessonChoiceProps } from "@bod/school";
import type { ComponentType } from "react";

import {
  Button,
  CommandForm,
  DateText,
  DetailSection,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  useExtension,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useAssignmentActions } from "../../workflow/hooks/useAssignments";
import { connectionQueries } from "../api";

export function AssignmentConnections({
  assignment,
  editable,
}: {
  assignment: AssignmentRead;
  editable: boolean;
}) {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const LessonChoice = useExtension<ComponentType<LessonChoiceProps>>("records.lesson-choice");
  const ChannelLink = useExtension<ComponentType<{ id: string }>>("records.channel-link");
  const ChannelChoice = useExtension<ComponentType<ChannelChoiceProps>>("records.channel-choice");
  const [editing, edit] = useState<"lesson" | "channel" | null>(null);
  const lesson = useQuery(connectionQueries.lesson(assignment.id));
  const channel = useQuery(connectionQueries.channel(assignment.id, can("communication.use")));
  if (editing === "lesson")
    return <LessonConnection assignment={assignment} onClose={() => edit(null)} />;
  if (editing === "channel")
    return <ChannelConnection assignment={assignment} onClose={() => edit(null)} />;
  const canLink = editable && assignment.status === "draft";
  const showLesson = canLink || !!lesson.data || !!lesson.error;
  const showChannel = can("communication.use") && (canLink || !!channel.data || !!channel.error);
  if (!showLesson && !showChannel) return null;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("connections.title")}
        description={canLink ? t("connections.hint") : undefined}
      />
      {showLesson && (
        <DetailSection title={t("connections.lesson")}>
          {lesson.isPending ? (
            <LoadingState />
          ) : lesson.error ? (
            <ErrorState error={lesson.error} onRetry={() => lesson.refetch()} />
          ) : lesson.data ? (
            <>
              <p>{t("connections.lessonLinked")}</p>
              <DateText value={lesson.data.created_at} includeTime />
            </>
          ) : (
            <p>{t("connections.noLesson")}</p>
          )}
          {canLink && LessonChoice && can("timetable.read") && lesson.isSuccess && !lesson.data && (
            <div className="page-actions">
              <Button variant="secondary" onClick={() => edit("lesson")}>
                {t("connections.linkLesson")}
              </Button>
            </div>
          )}
        </DetailSection>
      )}
      {showChannel && (
        <DetailSection title={t("connections.channel")}>
          {channel.isPending ? (
            <LoadingState />
          ) : channel.error ? (
            <ErrorState error={channel.error} onRetry={() => channel.refetch()} />
          ) : channel.data ? (
            ChannelLink ? (
              <ChannelLink id={channel.data.channel_id} />
            ) : (
              <p>{t("connections.channelLinked")}</p>
            )
          ) : (
            <p>{t("connections.noChannel")}</p>
          )}
          {canLink && ChannelChoice && channel.isSuccess && !channel.data && (
            <div className="page-actions">
              <Button variant="secondary" onClick={() => edit("channel")}>
                {t("connections.linkChannel")}
              </Button>
            </div>
          )}
        </DetailSection>
      )}
    </Panel>
  );
}

function LessonConnection({
  assignment,
  onClose,
}: {
  assignment: AssignmentRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useAssignmentActions();
  const [revision] = useState(assignment.revision);
  const LessonChoice = useExtension<ComponentType<LessonChoiceProps>>("records.lesson-choice");
  const [selected, select] = useState<ScheduleLesson | null>(null);
  return (
    <CommandForm
      recoverable
      title={t("connections.linkLesson")}
      values={{ selected }}
      onClose={onClose}
      disabled={!selected || !LessonChoice}
      onSubmit={() => {
        if (!selected) throw new Error(t("connections.chooseLesson"));
        return actions.linkLesson(assignment.id, {
          expected_revision: revision,
          ...(selected.lesson_occurrence_id
            ? { lesson_occurrence_id: selected.lesson_occurrence_id }
            : {
                timetable_entry_id: selected.timetable_entry_id,
                scheduled_date: selected.scheduled_date,
              }),
        });
      }}
    >
      <p>{t("connections.lessonHint")}</p>
      {LessonChoice && (
        <LessonChoice
          groupIds={[assignment.group_id]}
          subjectId={assignment.subject_id}
          value={selected}
          onChange={select}
        />
      )}
    </CommandForm>
  );
}

function ChannelConnection({
  assignment,
  onClose,
}: {
  assignment: AssignmentRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useAssignmentActions();
  const [revision] = useState(assignment.revision);
  const ChannelChoice = useExtension<ComponentType<ChannelChoiceProps>>("records.channel-choice");
  const [channel, selectChannel] = useState<ChannelRead | null>(null);
  return (
    <CommandForm
      recoverable
      title={t("connections.linkChannel")}
      values={{ channel }}
      onClose={onClose}
      disabled={!channel || !ChannelChoice}
      onSubmit={() => {
        if (!channel) throw new Error(t("connections.chooseChannel"));
        return actions.linkChannel(assignment.id, {
          channel_id: channel.id,
          expected_revision: revision,
        });
      }}
    >
      <p>{t("connections.channelHint")}</p>
      {ChannelChoice && (
        <ChannelChoice
          groupIds={[assignment.group_id]}
          subjectId={assignment.subject_id}
          value={channel}
          onChange={selectChannel}
        />
      )}
    </CommandForm>
  );
}
