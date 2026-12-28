import { Panel, PanelHeader, Skeleton, useTranslation } from "@bod/core";

import { AvailableAgendas } from "../components/AvailableAgendas";
import { DaySchedule } from "../components/DaySchedule";
import { ExcusePanel } from "../components/ExcuseTasks";
import { PendingSchoolSummary } from "../components/Metrics";
import { OverviewList, PendingOverviewRow } from "../components/OverviewList";
import { PersonalDayPlaceholder } from "../components/PersonalDayPlaceholder";
import { PendingSetup } from "../components/SchoolSetup";
import { SchoolAccess, SchoolShortcuts } from "../components/SchoolStart";
import { WeekPlaceholder } from "../components/WeekChart";
import { useOverview } from "../hooks/useOverview";
import { OverviewColumns, OverviewLayout } from "./OverviewLayout";

export function OverviewLoading() {
  const { t } = useTranslation("overview");
  const model = useOverview();
  const { view, day } = model;
  const tasks = model.deadlines && (
    <PendingPanel title={t(model.parent ? "work.account" : "work.title")} />
  );
  return (
    <OverviewLayout
      model={model}
      loading
      priority={
        model.canDecide && (
          <ExcusePanel
            state={{ status: "loading" }}
            retry={() => undefined}
            collapsible={view !== "tasks"}
          />
        )
      }
    >
      {view === "personal" ? (
        <PersonalDayPlaceholder display={model} side={tasks} />
      ) : view === "agendas" ? (
        !model.pinned.length && <AvailableAgendas model={model} />
      ) : view === "tasks" ? (
        tasks
      ) : (
        <OverviewColumns
          main={
            <>
              {model.setupFirst && (model.needsSchoolAccess ? <SchoolAccess /> : <PendingSetup />)}
              {day && <DaySchedule title={t("day.title")} state={{ status: "loading" }} />}
              {model.schoolWeek && (
                <Panel surface="card" stack="compact">
                  <PanelHeader title={t("week.title")} description={<Skeleton variant="value" />} />
                  <WeekPlaceholder chart />
                </Panel>
              )}
              {model.hasSchoolTasks && model.records && <PendingPanel title={t("tasks.records")} />}
              {model.drafts && <PendingPanel title={t("tasks.drafts")} />}
            </>
          }
          side={
            <>
              {view === "teacher" && model.records && <PendingPanel title={t("tasks.records")} />}
              {tasks}
              {model.needsSchoolAccess && <SchoolShortcuts />}
              {model.summary && <PendingSchoolSummary />}
              {model.hasSchoolRecords && !model.setupFirst && <PendingSetup />}
              {model.sizes && !model.summary && <PendingPanel title={t("school.classSizes")} />}
            </>
          }
        />
      )}
    </OverviewLayout>
  );
}

function PendingPanel({ title }: { title: string }) {
  return (
    <Panel surface="card" stack="compact">
      <PanelHeader title={title} />
      <OverviewList aria-hidden="true">
        <PendingOverviewRow />
        <PendingOverviewRow />
      </OverviewList>
    </Panel>
  );
}
