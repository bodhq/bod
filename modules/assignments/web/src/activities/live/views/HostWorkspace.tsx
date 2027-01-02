import type { ChannelRead, ScheduleLesson } from "@bod/api-client";

import {
  Badge,
  Checkbox,
  ChoiceGroup,
  clampPageOffset,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  MoreRows,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  useExtension,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { Radio } from "lucide-react";
import { useState } from "react";

import { AssignmentDialog } from "../../../workspace/views/AssignmentDialog";
import { activityQueries } from "../../api";
import { ActivityDialog } from "../../authoring/views/TeacherActivities";
import { ActivityHeader } from "../../views/ActivityHeader";
import { ActivityLibrary } from "../../views/ActivityLibrary";
import { LiveHost } from "../components/LiveHost";

export function HostWorkspace() {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const LessonChoice = useExtension("records.lesson-choice");
  const ChannelChoice = useExtension("records.channel-choice");
  const [editing, edit] = useQueryValue("liveActivity");
  const [id, select] = useQueryValue("liveSession");
  const [requestedKind, setKind] = useState("catalog");
  const [lesson, setLesson] = useState<ScheduleLesson | null>(null);
  const [channel, setChannel] = useState<ChannelRead | null>(null);
  const [school, setSchool] = useState(false);
  const [completed, setCompleted] = useState(false);
  const manager = can("activities.manage");
  const choices = [
    { value: "catalog", label: t("host.catalog") },
    ...(LessonChoice && can("timetable.read")
      ? [{ value: "lesson", label: t("host.lesson") }]
      : []),
    ...(ChannelChoice && can("communication.use")
      ? [{ value: "channel", label: t("host.channel") }]
      : []),
  ];
  const kind = choices.some((row) => row.value === requestedKind)
    ? requestedKind
    : choices[0]?.value;
  const context =
    kind === "lesson" && lesson?.lesson_occurrence_id
      ? { lesson_occurrence_id: lesson.lesson_occurrence_id }
      : kind === "channel" && channel
        ? { channel_id: channel.id }
        : null;
  const contextual = useQuery({ ...activityQueries.contexts(context), enabled: !!context });
  const catalog = useQuery({
    ...activityQueries.liveCatalog(!manager || !school, completed),
    enabled: kind === "catalog",
  });
  const prepared = useQuery({
    ...activityQueries.catalog(!manager || !school, false, undefined),
    enabled: kind === "catalog",
  });
  const live = (prepared.data ?? []).filter((row) => row.delivery_mode === "live");
  const query = kind === "catalog" ? catalog : contextual;
  const needsContext = kind !== "catalog" && !context;
  const [offset, setOffset] = useState(0);
  const rows = [...(query.data ?? [])].sort(
    (a, b) =>
      Number(a.status === "completed") - Number(b.status === "completed") ||
      b.created_at.localeCompare(a.created_at),
  );
  const page = clampPageOffset(offset, rows.length, 10);

  return (
    <Panel stack>
      {!id && (
        <ActivityDialog
          selected={editing}
          select={edit}
          initialMode="live"
          onLive={(session) => select(session, { liveActivity: "" })}
        />
      )}
      {id && (
        <AssignmentDialog title={t("activity.live")} wide onClose={() => select("")}>
          <LiveHost key={id} id={id} onClose={() => select("")} />
        </AssignmentDialog>
      )}
      <Panel stack>
        <ActivityHeader
          title={t("host.title")}
          description={t("host.titleHint")}
          createLabel={t("host.create")}
          create={can("activities.write") ? () => edit("new") : undefined}
          disabled={needsContext}
          busy={!needsContext && (query.isFetching || (kind === "catalog" && prepared.isFetching))}
          refresh={() => {
            void query.refetch();
            if (kind === "catalog") void prepared.refetch();
          }}
        >
          {choices.length > 1 && (
            <ChoiceGroup
              variant="filter"
              layout="grid"
              label={t("host.findBy")}
              value={kind ?? ""}
              options={choices}
              onChange={(value) => {
                setKind(value);
                setOffset(0);
              }}
            />
          )}
          {kind === "catalog" && (
            <>
              <Checkbox
                checked={completed}
                label={t("host.withCompleted")}
                onChange={(e) => {
                  setCompleted(e.target.checked);
                  setOffset(0);
                }}
              />
              {manager && (
                <Checkbox
                  checked={school}
                  label={t("author.school")}
                  onChange={(e) => {
                    setSchool(e.target.checked);
                    setOffset(0);
                  }}
                />
              )}
            </>
          )}
        </ActivityHeader>
      </Panel>
      {kind === "lesson" && LessonChoice && (
        <LessonChoice
          value={lesson}
          onChange={(value) => {
            setLesson(value);
            setOffset(0);
          }}
        />
      )}
      {kind === "channel" && ChannelChoice && (
        <ChannelChoice
          writable={false}
          value={channel}
          onChange={(value) => {
            setChannel(value);
            setOffset(0);
          }}
        />
      )}
      {needsContext ? (
        <EmptyState
          title={t(
            kind === "channel"
              ? "host.selectChannel"
              : lesson
                ? "host.noSessions"
                : "host.selectLesson",
          )}
        />
      ) : query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          {rows.length > 0 && kind === "catalog" && <PanelHeader title={t("host.sessions")} />}
          {!rows.length ? (
            kind !== "catalog" ? (
              <EmptyState title={t("host.noSessions")} />
            ) : null
          ) : (
            <ul className="ui-plain-list">
              {rows.slice(0, page + 10).map((row) => (
                <RecordRow
                  key={row.id}
                  title={row.title}
                  open={{ label: t("open"), onClick: () => select(row.id) }}
                  badge={<Badge kind="status">{t(`activity.live.${row.status}`)}</Badge>}
                  metadata={<DateText value={row.created_at} includeTime />}
                />
              ))}
            </ul>
          )}
          <MoreRows offset={page} total={rows.length} pageSize={10} onChange={setOffset} />
          {kind === "catalog" &&
            (prepared.isPending ? (
              <LoadingState />
            ) : prepared.error ? (
              <ErrorState error={prepared.error} onRetry={() => prepared.refetch()} />
            ) : live.length ? (
              <Panel stack>
                <PanelHeader title={t("host.prepared")} />
                <ActivityLibrary rows={live} onOpen={edit} teacher />
              </Panel>
            ) : (
              !rows.length && (
                <EmptyState
                  icon={<Radio size={32} />}
                  title={t(school ? "host.emptySchool" : "host.empty")}
                  action={
                    manager &&
                    !school && (
                      <NavigationButton
                        size="default"
                        onClick={() => {
                          setSchool(true);
                          setOffset(0);
                        }}
                      >
                        {t("host.showSchool")}
                      </NavigationButton>
                    )
                  }
                  description={can("activities.write") ? t("host.readyHint") : undefined}
                />
              )
            ))}
        </>
      )}
    </Panel>
  );
}
