import { ExcuseTasks } from "../components/ExcuseTasks";
import { PersonalDay } from "../components/PersonalDay";
import { SchoolSetup } from "../components/SchoolSetup";
import { SchoolTasks } from "../components/SchoolTasks";
import { TeacherDay } from "../components/TeacherDay";
import { useOverview } from "../hooks/useOverview";
import "../overview.css";
import { OverviewLayout } from "./OverviewLayout";

export default function OverviewView() {
  const overview = useOverview();
  return (
    <OverviewLayout
      overview={overview}
      personal={<PersonalDay />}
      excuses={<ExcuseTasks />}
      teacher={<TeacherDay />}
      tasks={<SchoolTasks />}
      records={<SchoolSetup />}
    />
  );
}
