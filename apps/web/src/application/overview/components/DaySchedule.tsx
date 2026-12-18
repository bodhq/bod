import type { ContentState } from "@bod/core";
import type { ReactNode } from "react";

import {
  AsyncList,
  dateLabel,
  Panel,
  PanelHeader,
  timeLabel,
  useTranslation,
  ValueText,
} from "@bod/core";

import { lessonPhase } from "../day";
import { OverviewRow, PendingOverviewRow } from "./OverviewList";

export interface DayLesson {
  id: string;
  title: string;
  starts: string;
  ends: string;
  room?: string | null;
  person?: string | null;
  changed?: boolean;
  recordStatus?: "signed" | "draft" | "missing";
  action?: ReactNode;
}

export function DaySchedule({
  title,
  day,
  context,
  now,
  actions,
  state,
  retry = () => {},
  summary,
}: {
  title: string;
  day?: string;
  context?: string;
  now?: number | null;
  actions?: ReactNode;
  state: ContentState<readonly DayLesson[]>;
  retry?: () => unknown;
  summary?: string;
}) {
  const { t } = useTranslation("overview");
  return (
    <Panel className="ui-stack" data-compact>
      <PanelHeader
        title={title}
        description={[context, day && dateLabel(day)].filter(Boolean).join(", ") || undefined}
        actions={actions}
      />
      {summary && <p className="overview-note">{summary}</p>}
      <AsyncList
        state={state}
        onRetry={retry}
        getKey={(lesson) => lesson.id}
        className="overview-list overview-schedule"
        label={title}
        empty={<p className="overview-note">{t("day.empty")}</p>}
      >
        {(item) => {
          if (item.status === "loading") return <PendingOverviewRow timed />;
          const lesson = item.data;
          const current = lessonPhase(lesson.starts, lesson.ends, now ?? null) === "current";
          return (
            <OverviewRow
              leading={
                <>
                  <time dateTime={lesson.starts}>{timeLabel(lesson.starts)}</time>
                  <span className="overview-time-separator">–</span>
                  <time dateTime={lesson.ends}>{timeLabel(lesson.ends)}</time>
                </>
              }
              title={lesson.title}
              current={current}
              detail={
                <>
                  {lesson.person && <span>{lesson.person}</span>}
                  {lesson.room && <span>{t("day.room", { room: lesson.room })}</span>}
                  {current && <ValueText tone="info">{t("day.current")}</ValueText>}
                  {lesson.changed && <ValueText tone="info">{t("day.changed")}</ValueText>}
                  {lesson.recordStatus && (
                    <ValueText>{t(`day.record.${lesson.recordStatus}`)}</ValueText>
                  )}
                </>
              }
              action={lesson.action}
            />
          );
        }}
      </AsyncList>
    </Panel>
  );
}
