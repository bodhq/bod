import type { ReactNode } from "react";

import {
  EmptyState,
  NavList,
  navigationTitle,
  Panel,
  PanelHeader,
  useAuthUser,
  usePermissions,
  useRecordCatalog,
  useTranslation,
} from "@bod/core";

import { useModules } from "../../catalog";
import { ClassSizes } from "../components/ClassSizes";
import { Deadlines } from "../components/Deadlines";
import { ExcuseTasks } from "../components/ExcuseTasks";
import { PersonalDay } from "../components/PersonalDay";
import { SchoolSetup, SchoolSummary } from "../components/SchoolSetup";
import { SchoolTasks } from "../components/SchoolTasks";
import { SchoolWeek } from "../components/SchoolWeek";
import { TeacherDay } from "../components/TeacherDay";
import { useOverview } from "../hooks/useOverview";
import { useSchoolSetup } from "../hooks/useSchoolSetup";
import { OverviewColumns, OverviewLayout } from "./OverviewLayout";

export default function OverviewView() {
  const model = useOverview();
  const {
    personal,
    parent,
    teacher,
    schedule,
    journal,
    deadlines,
    canDecide,
    hasSchoolRecords,
    hasSchoolTasks,
  } = model;
  const due = deadlines ? (
    <Deadlines
      parent={parent}
      hideEmpty={
        (teacher && (schedule || journal)) || hasSchoolRecords || hasSchoolTasks || canDecide
      }
    />
  ) : null;
  const excuses = canDecide ? (
    <ExcuseTasks hideEmpty={!teacher && (hasSchoolTasks || hasSchoolRecords)} />
  ) : null;
  return (
    <OverviewLayout>
      {personal && (schedule || journal) ? (
        <PersonalDay side={due} />
      ) : teacher && (schedule || journal) ? (
        <TeacherDay
          side={
            excuses || due ? (
              <>
                {excuses}
                {due}
              </>
            ) : null
          }
        />
      ) : hasSchoolRecords || hasSchoolTasks || model.schoolWeek || canDecide ? (
        <SchoolDashboard model={model} due={due} excuses={excuses} />
      ) : (
        due || <AvailableAgendas personal={personal} />
      )}
    </OverviewLayout>
  );
}

function SchoolDashboard({
  model,
  due,
  excuses,
}: {
  model: ReturnType<typeof useOverview>;
  due: ReactNode;
  excuses: ReactNode;
}) {
  const { resources } = useRecordCatalog();
  const can = usePermissions();
  const { hasSchoolRecords, schoolWeek, hasSchoolTasks } = model;
  const setup = useSchoolSetup(
    hasSchoolRecords &&
      can("school.manage") &&
      resources.some((item) => item.id === "school_years"),
  );
  return (
    <>
      {hasSchoolRecords && <SchoolSummary model={setup} />}
      <OverviewColumns
        main={
          <>
            {schoolWeek && <SchoolWeek />}
            {hasSchoolTasks && <SchoolTasks />}
          </>
        }
        side={
          <>
            {excuses}
            {hasSchoolRecords && <ClassSizes model={setup} />}
            {hasSchoolRecords && <SchoolSetup model={setup} />}
            {due}
          </>
        }
      />
    </>
  );
}

function AvailableAgendas({ personal }: { personal: boolean }) {
  const { t } = useTranslation("overview");
  const modules = useModules();
  const user = useAuthUser();
  const can = usePermissions();
  const role = modules.map((module) => module.audience?.(user)).find(Boolean);
  const links = modules.filter((module) => module.canAccess(can, role));
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("account.agendas")} />
      {links.length ? (
        <NavList
          ariaLabel={t("account.agendas")}
          items={links.map((module) => ({
            ...module.navigation,
            title: navigationTitle(module.navigation, personal),
          }))}
        />
      ) : (
        <EmptyState title={t("account.empty")} />
      )}
    </Panel>
  );
}
