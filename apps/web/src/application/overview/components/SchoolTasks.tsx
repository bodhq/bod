import { DateText, queryContent, rowLabel, schoolDay, useTranslation } from "@bod/core";

import { useOverviewApis } from "../api";
import { useSchoolTasks } from "../hooks/useSchoolTasks";
import { OverviewLink } from "./OverviewList";
import { TaskPanel } from "./TaskPanel";

export function SchoolTasks() {
  const { t } = useTranslation("overview");
  const { classbook } = useOverviewApis();
  const { lessonsEnabled, draftsEnabled, lessons, drafts, openLessons, openVersions } =
    useSchoolTasks();
  return (
    <>
      {lessonsEnabled && classbook && (
        <TaskPanel
          title={t("tasks.lessons")}
          description={t("attendance.month")}
          href="/app/classbook?view=lessons"
          linkLabel={t("tasks.journal")}
          state={queryContent(lessons, () => openLessons)}
          retry={lessons.refetch}
          empty={t("tasks.emptyLessons")}
          getKey={(entry) => entry.id}
        >
          {(entry) => (
            <OverviewLink
              title={entry.subject_name || entry.topic || t("tasks.missingTopic")}
              detail={
                <>
                  <DateText value={entry.starts_at} includeTime />
                  {entry.group_name && <span>{entry.group_name}</span>}
                </>
              }
              label={t("tasks.openLesson")}
              href={classbook.journalHref(
                { key: entry.id, starts: entry.starts_at, entry },
                schoolDay(entry.starts_at),
              )}
            />
          )}
        </TaskPanel>
      )}
      {draftsEnabled && (
        <TaskPanel
          title={t("tasks.drafts")}
          href="/app/timetable?view=manage"
          linkLabel={t("tasks.manage")}
          state={queryContent(drafts, () => openVersions)}
          retry={drafts.refetch}
          empty={t("tasks.emptyDrafts")}
          getKey={(version) => String(version.id)}
        >
          {(version) => (
            <OverviewLink
              title={rowLabel(version)}
              detail={
                typeof version.created_at === "string" && (
                  <DateText value={version.created_at} includeTime />
                )
              }
              label={t("tasks.openDraft")}
              href={`/app/timetable?view=manage&step=versions&plan=${encodeURIComponent(String(version.teaching_plan_id))}&version=${encodeURIComponent(String(version.id))}`}
            />
          )}
        </TaskPanel>
      )}
    </>
  );
}
