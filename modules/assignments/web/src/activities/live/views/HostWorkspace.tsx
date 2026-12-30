import type { ChannelRead, ScheduleLesson } from "@bod/api-client";

import {
  Badge,
  BrandHeader,
  Button,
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
  PanelToolbar,
  RecordRow,
  useExtension,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useState } from "react";

import { AssignmentDialog } from "../../../workspace/views/AssignmentDialog";
import { activityQueries } from "../../api";
import { LiveHost } from "../components/LiveHost";

export function HostWorkspace() {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const LessonChoice = useExtension("records.lesson-choice");
  const ChannelChoice = useExtension("records.channel-choice");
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
      {id && (
        <AssignmentDialog title={t("activity.live")} wide onClose={() => select("")}>
          <LiveHost key={id} id={id} onClose={() => select("")} />
        </AssignmentDialog>
      )}
      <BrandHeader
        heading={
          <PanelHeader
            variant="page"
            title={t("host.title")}
            actionLayout="fixed"
            actions={
              <Button
                size="icon"
                variant="secondary"
                title={t("host.refresh")}
                aria-label={t("host.refresh")}
                disabled={needsContext}
                isLoading={!needsContext && query.isFetching}
                onClick={() => query.refetch()}
              >
                <RefreshCw size={18} aria-hidden="true" />
              </Button>
            }
          />
        }
      >
        <PanelToolbar>
          {choices.length > 1 && (
            <ChoiceGroup
              variant="filter"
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
            <div className="page-actions">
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
            </div>
          )}
        </PanelToolbar>
      </BrandHeader>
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
          title={t(lesson && kind === "lesson" ? "host.noSessions" : "host.selectContext")}
        />
      ) : query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          {!rows.length ? (
            <EmptyState title={t("host.noSessions")} />
          ) : (
            <ul className="ui-plain-list">
              {rows.slice(0, page + 10).map((row) => (
                <RecordRow
                  key={row.id}
                  title={row.title}
                  actions={
                    <NavigationButton size="default" onClick={() => select(row.id)}>
                      {t("open")}
                    </NavigationButton>
                  }
                >
                  <div className="assignment-facts">
                    <Badge kind="status">{t(`activity.live.${row.status}`)}</Badge>
                    <DateText value={row.created_at} includeTime />
                  </div>
                </RecordRow>
              ))}
            </ul>
          )}
          <MoreRows offset={page} total={rows.length} pageSize={10} onChange={setOffset} />
        </>
      )}
    </Panel>
  );
}
