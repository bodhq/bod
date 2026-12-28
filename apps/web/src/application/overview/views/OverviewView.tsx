import type { ReactNode } from "react";

import { usePermissions, useRecordCatalog } from "@bod/core";

import { AvailableAgendas } from "../components/AvailableAgendas";
import { ClassSizes } from "../components/ClassSizes";
import { Deadlines } from "../components/Deadlines";
import { ExcuseTasks } from "../components/ExcuseTasks";
import { PersonalDay } from "../components/PersonalDay";
import { SchoolSetup, SchoolSummary } from "../components/SchoolSetup";
import { SchoolAccess, SchoolShortcuts } from "../components/SchoolStart";
import { SchoolTasks } from "../components/SchoolTasks";
import { SchoolWeek } from "../components/SchoolWeek";
import { TeacherDay } from "../components/TeacherDay";
import { type OverviewModel, useOverview } from "../hooks/useOverview";
import { useSchoolSetup } from "../hooks/useSchoolSetup";
import { OverviewColumns, OverviewLayout } from "./OverviewLayout";

export default function OverviewView() {
  const model = useOverview();
  const { parent, teacher, day, deadlines, canDecide, view } = model;
  const school = view === "school";
  const side = deadlines && <Deadlines parent={parent} hideEmpty={(teacher && day) || school} />;
  return (
    <OverviewLayout
      model={model}
      priority={canDecide && <ExcuseTasks collapsible={view !== "tasks"} />}
    >
      {view === "personal" ? (
        <PersonalDay side={side} display={model} />
      ) : view === "teacher" ? (
        <TeacherDay side={side} display={model} />
      ) : school ? (
        <SchoolDashboard model={model} side={side} />
      ) : view === "tasks" ? (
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
  const starting = model.needsSchoolAccess || setup.needsFirstYear || !!setup.error;
  const leadWithSetup = model.setupFirst || setup.needsFirstYear;
  const preparation = model.needsSchoolAccess ? (
    <SchoolAccess />
  ) : (
    hasSchoolRecords && <SchoolSetup model={setup} />
  );
  return (
    <OverviewColumns
      main={
        <>
          {leadWithSetup && preparation}
          {schoolWeek && <SchoolWeek />}
          {hasSchoolTasks && <SchoolTasks display={model} />}
        </>
      }
      side={
        <>
          {side}
          {model.summary && <SchoolSummary model={setup} sizes={model.sizes} />}
          {model.sizes && !model.summary && <ClassSizes model={setup} standalone />}
          {starting ? <SchoolShortcuts /> : !leadWithSetup && preparation}
        </>
      }
    />
  );
}
