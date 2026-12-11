import type { ClassbookEntriesRead } from "@bod/api-client/types.gen";
import type { ContentState, Row } from "@bod/core";

import {
  AsyncList,
  BadgeGroup,
  ButtonLink,
  ContentColumns,
  DataRow,
  DateText,
  Panel,
  PanelHeader,
  queryContent,
  rowLabel,
  Skeleton,
  schoolDay,
  timeLabel,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";

import { useOverviewApis } from "../api";
import { useSchoolTasks } from "../hooks/useSchoolTasks";
import "../messages";

type JournalHref = ReturnType<typeof useOverviewApis>["classbook"]["journalHref"];

function SchoolTaskPanels({
  lessonsEnabled,
  draftsEnabled,
  lessons,
  drafts,
  journalHref,
  retryLessons,
  retryDrafts,
}: {
  lessonsEnabled: boolean;
  draftsEnabled: boolean;
  lessons: ContentState<readonly ClassbookEntriesRead[]>;
  drafts: ContentState<readonly Row[]>;
  journalHref?: JournalHref;
  retryLessons: () => unknown;
  retryDrafts: () => unknown;
}) {
  const { t } = useTranslation("overview");
  return (
    <ContentColumns>
      {lessonsEnabled && (
        <Panel className="ui-stack">
          <PanelHeader title={t("tasks.lessons")} description={t("tasks.lessonsDescription")} />
          <BadgeGroup>
            {lessons.status === "ready" ? (
              <ValueText tone={lessons.data.length ? "warning" : "neutral"}>
                {t("tasks.lessonCount", { count: lessons.data.length })}
              </ValueText>
            ) : (
              <Skeleton variant="badge" />
            )}
          </BadgeGroup>
          <AsyncList
            limit={5}
            state={lessons}
            onRetry={retryLessons}
            label={t("tasks.lessons")}
            className="dashboard-list"
            getKey={(entry) => entry.id}
            empty={<p>{t("tasks.emptyLessons")}</p>}
          >
            {(item) => (
              <DataRow
                value={item}
                title={(entry) => entry.topic || t("tasks.missingTopic")}
                fields={[
                  {
                    key: "date",
                    render: (entry) => (
                      <DateText value={entry.starts_at} label={t("schedule.date")} />
                    ),
                  },
                  {
                    key: "time",
                    render: (entry) => <ValueText>{timeLabel(entry.starts_at)}</ValueText>,
                  },
                ]}
                actions={(entry) =>
                  journalHref && (
                    <ButtonLink
                      href={journalHref(
                        { key: entry.id, starts: entry.starts_at, entry },
                        schoolDay(entry.starts_at),
                      )}
                    >
                      {t("tasks.openLesson")}
                    </ButtonLink>
                  )
                }
              />
            )}
          </AsyncList>
          <ButtonLink href="/app/classbook?view=lessons">{t("tasks.journal")}</ButtonLink>
        </Panel>
      )}
      {draftsEnabled && (
        <Panel className="ui-stack">
          <PanelHeader title={t("tasks.drafts")} description={t("tasks.draftsDescription")} />
          <BadgeGroup>
            {drafts.status === "ready" ? (
              <ValueText>{t("tasks.draftCount", { count: drafts.data.length })}</ValueText>
            ) : (
              <Skeleton variant="badge" />
            )}
          </BadgeGroup>
          <AsyncList
            limit={5}
            state={drafts}
            onRetry={retryDrafts}
            label={t("tasks.drafts")}
            className="dashboard-list"
            getKey={(version) => String(version.id)}
            empty={<p>{t("tasks.emptyDrafts")}</p>}
          >
            {(item) => (
              <DataRow
                value={item}
                title={rowLabel}
                fields={[
                  { key: "status", render: () => <ValueText>{t("tasks.draftStatus")}</ValueText> },
                ]}
                actions={(version) => (
                  <ButtonLink
                    href={`/app/timetable?view=manage&step=versions&plan=${encodeURIComponent(String(version.teaching_plan_id))}&version=${encodeURIComponent(String(version.id))}`}
                  >
                    {t("tasks.openDraft")}
                  </ButtonLink>
                )}
              />
            )}
          </AsyncList>
          <ButtonLink href="/app/timetable?view=manage">{t("tasks.manage")}</ButtonLink>
        </Panel>
      )}
    </ContentColumns>
  );
}

export function SchoolTasks() {
  const {
    classbook: { journalHref },
  } = useOverviewApis();
  const { lessonsEnabled, draftsEnabled, lessons, drafts, openLessons, openVersions } =
    useSchoolTasks();
  return (
    <SchoolTaskPanels
      lessonsEnabled={lessonsEnabled}
      draftsEnabled={draftsEnabled}
      lessons={queryContent(lessons, () => openLessons)}
      drafts={queryContent(drafts, () => openVersions)}
      journalHref={journalHref}
      retryLessons={() => lessons.refetch()}
      retryDrafts={() => drafts.refetch()}
    />
  );
}

export function SchoolTasksLoading() {
  const can = usePermissions();
  return (
    <SchoolTaskPanels
      lessonsEnabled={can("classbook.manage") && can("classbook.read")}
      draftsEnabled={can("timetable.edit")}
      lessons={{ status: "loading" }}
      drafts={{ status: "loading" }}
      retryLessons={() => {}}
      retryDrafts={() => {}}
    />
  );
}
