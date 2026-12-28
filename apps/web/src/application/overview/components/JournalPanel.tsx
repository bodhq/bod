import type { useSchoolTasks } from "../hooks/useSchoolTasks";

import { DateText, queryContent, schoolDay, useTranslation } from "@bod/core";

import { useModuleLink } from "../../hooks/useModuleLink";
import { useOverviewApis } from "../api";
import { LessonAttendance } from "./LessonAttendance";
import { OverviewLink } from "./OverviewList";
import { SignedProgress } from "./SignedProgress";
import { TaskPanel } from "./TaskPanel";

type Lessons = ReturnType<typeof useSchoolTasks>["lessons"];

// pro prehled tridnice, zapis otevri v prislusne hodine.
export function JournalPanel({
  lessons,
  records = lessons.data ?? [],
}: {
  lessons: Lessons;
  records?: Lessons["data"];
}) {
  const link = useModuleLink();
  const { t } = useTranslation("overview");
  const { classbook } = useOverviewApis();
  if (!classbook) return null;
  const signed = records.filter((entry) => entry.status === "signed");
  const drafts = records
    .filter((entry) => entry.status === "draft")
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  return (
    <TaskPanel
      title={t("tasks.records")}
      description={drafts.length ? t("tasks.pending", { count: drafts.length }) : undefined}
      summary={
        lessons.isSuccess &&
        records.length > 0 && (
          <>
            <SignedProgress period="month" signed={signed.length} total={records.length} />
            <LessonAttendance lessons={signed} />
          </>
        )
      }
      href={link("classbook", "view=lessons")}
      linkLabel={t("tasks.journal")}
      state={queryContent(lessons, () => drafts)}
      retry={lessons.refetch}
      empty={records.length ? undefined : t("tasks.noRecords")}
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
  );
}
