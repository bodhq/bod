import {
  EmptyState,
  NavList,
  navigationTitle,
  Panel,
  PanelHeader,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";

import { useModules } from "../../catalog";
import { Deadlines } from "../components/Deadlines";
import { ExcuseTasks } from "../components/ExcuseTasks";
import { PersonalDay } from "../components/PersonalDay";
import { SchoolSetup } from "../components/SchoolSetup";
import { SchoolTasks } from "../components/SchoolTasks";
import { TeacherDay } from "../components/TeacherDay";
import { useOverview } from "../hooks/useOverview";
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
      ) : hasSchoolRecords || hasSchoolTasks || canDecide ? (
        <OverviewColumns
          main={
            canDecide || hasSchoolTasks ? (
              <>
                {excuses}
                {hasSchoolTasks && <SchoolTasks />}
              </>
            ) : undefined
          }
          side={
            hasSchoolRecords || due ? (
              <>
                {hasSchoolRecords && <SchoolSetup />}
                {due}
              </>
            ) : undefined
          }
        />
      ) : (
        due || <AvailableAgendas personal={personal} />
      )}
    </OverviewLayout>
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
