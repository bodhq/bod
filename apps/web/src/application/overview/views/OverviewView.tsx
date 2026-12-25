import type { ReactNode } from "react";

import {
  EmptyState,
  NavList,
  Panel,
  PanelHeader,
  usePermissions,
  useRecordCatalog,
  useTranslation,
} from "@bod/core";

import { ClassSizes } from "../components/ClassSizes";
import { Deadlines } from "../components/Deadlines";
import { ExcuseTasks } from "../components/ExcuseTasks";
import { PersonalDay } from "../components/PersonalDay";
import { SchoolSetup, SchoolSummary } from "../components/SchoolSetup";
import { SchoolTasks } from "../components/SchoolTasks";
import { SchoolWeek } from "../components/SchoolWeek";
import { TeacherDay } from "../components/TeacherDay";
import { type OverviewModel, useOverview } from "../hooks/useOverview";
import { useSchoolSetup } from "../hooks/useSchoolSetup";
import { OverviewColumns, OverviewLayout } from "./OverviewLayout";

export default function OverviewView() {
  const model = useOverview();
  const {
    personal,
    parent,
    teacher,
    day,
    attendance,
    records,
    deadlines,
    canDecide,
    hasSchoolRecords,
    hasSchoolTasks,
    schoolWeek,
  } = model;
  const school = hasSchoolRecords || hasSchoolTasks || schoolWeek;
  const side = (
    <>
      {canDecide && <ExcuseTasks hideEmpty={!teacher && school} />}
      {deadlines && <Deadlines parent={parent} hideEmpty={(teacher && day) || school} />}
    </>
  );
  return (
    <OverviewLayout model={model}>
      {personal && (day || attendance) ? (
        <PersonalDay side={side} display={model} />
      ) : teacher && (day || records) ? (
        <TeacherDay side={side} display={model} />
      ) : school ? (
        <SchoolDashboard model={model} side={side} />
      ) : canDecide || deadlines ? (
        side
      ) : (
        !model.pinned.length && <AvailableAgendas model={model} />
      )}
    </OverviewLayout>
  );
}

function SchoolDashboard({ model, side }: { model: OverviewModel; side: ReactNode }) {
  const { resources } = useRecordCatalog();
  const can = usePermissions();
  const { hasSchoolRecords, schoolWeek, hasSchoolTasks } = model;
  const setup = useSchoolSetup(
    hasSchoolRecords &&
      can("school.manage") &&
      resources.some((item) => item.id === "school_years"),
  );
  const preparation = hasSchoolRecords && <SchoolSetup model={setup} />;
  return (
    <>
      {model.summary && <SchoolSummary model={setup} />}
      <OverviewColumns
        main={
          <>
            {setup.needsFirstYear && preparation}
            {schoolWeek && <SchoolWeek />}
            {hasSchoolTasks && <SchoolTasks display={model} />}
          </>
        }
        side={
          <>
            {side}
            {model.sizes && <ClassSizes model={setup} />}
            {!setup.needsFirstYear && preparation}
          </>
        }
      />
    </>
  );
}

function AvailableAgendas({ model }: { model: OverviewModel }) {
  const { t } = useTranslation("overview");
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("account.agendas")} />
      {model.links.length ? (
        <NavList ariaLabel={t("account.agendas")} items={model.links} />
      ) : (
        <EmptyState title={t("account.empty")} />
      )}
    </Panel>
  );
}
