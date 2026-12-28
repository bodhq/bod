import type { OverviewModel } from "../hooks/useOverview";

import { DateText, queryContent, rowLabel, useTranslation } from "@bod/core";

import { useModuleLink } from "../../hooks/useModuleLink";
import { useSchoolTasks } from "../hooks/useSchoolTasks";
import { JournalPanel } from "./JournalPanel";
import { OverviewLink } from "./OverviewList";
import { TaskPanel } from "./TaskPanel";

export function SchoolTasks({ display }: { display: OverviewModel }) {
  const link = useModuleLink();
  const { t } = useTranslation("overview");
  const { lessonsEnabled, draftsEnabled, lessons, drafts, openVersions } = useSchoolTasks(display);
  return (
    <>
      {lessonsEnabled && <JournalPanel lessons={lessons} />}
      {draftsEnabled &&
        (!drafts.isSuccess ||
          openVersions.length > 0 ||
          (!lessonsEnabled && !display.schoolWeek && !display.hasSchoolRecords)) && (
          <TaskPanel
            title={t("tasks.drafts")}
            href={link("timetable", "view=manage")}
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
                href={link(
                  "timetable",
                  `view=manage&step=versions&plan=${encodeURIComponent(String(version.teaching_plan_id))}&version=${encodeURIComponent(String(version.id))}`,
                )}
              />
            )}
          </TaskPanel>
        )}
    </>
  );
}
