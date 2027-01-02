import {
  AsyncList,
  isSchoolDate,
  ModuleLayout,
  Panel,
  PanelHeader,
  RecordRow,
  Skeleton,
  today,
  useAuthUser,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import { JournalHeader } from "../../journal/components/JournalHeader";
import { ClassbookNavigation } from "../components/ClassbookNavigation";
import { useExcuseScope } from "../hooks/useExcuseScope";
import { classbookViews } from "../navigation";
import "../styles.css";

export function ClassbookLoadingView() {
  const { t } = useTranslation("classbook");
  const [selectedDay] = useQueryValue("den");
  const [view] = useQueryValue("view");
  const user = useAuthUser();
  const can = usePermissions();
  const day = isSchoolDate(selectedDay) ? selectedDay : today();
  const role = user?.active_context ?? user?.active_role;
  const personal = ["student", "parent"].includes(role ?? "");
  const scoped = role === "teacher" && can("attendance.excuse") && !can("classbook.manage");
  const access = useExcuseScope(scoped);
  const views = classbookViews(can, role, scoped ? access.data?.scope : undefined);
  const current =
    views.find((item) => item.id === (view === "attendance" ? "excuses" : view)) ?? views[0];
  const navigation =
    views.length > 1 ? (
      <ClassbookNavigation
        views={views}
        active={current?.id ?? ""}
        label={t(personal ? "navigation.personal" : "navigation.title")}
      />
    ) : undefined;
  if (current?.id !== "lessons")
    return (
      <ModuleLayout
        title={t(personal ? "navigation.personal" : "navigation.title")}
        navigation={navigation}
      >
        <Panel stack>
          <PanelHeader
            variant="page"
            description={<Skeleton variant="value" />}
            title={
              view === "attendance" &&
              personal &&
              can("attendance.request") &&
              can("classbook.read")
                ? t("excuses.newTitle")
                : current?.title
            }
          />
          <AsyncList
            state={{ status: "loading" }}
            onRetry={() => {}}
            label={t(personal ? "navigation.personal" : "navigation.title")}
            empty={null}
            getKey={() => ""}
          >
            {() => <RecordRow pending />}
          </AsyncList>
        </Panel>
      </ModuleLayout>
    );
  return (
    <ModuleLayout title={t("navigation.title")} navigation={navigation}>
      <section className="lesson-journal">
        <div className="ui-split journal-workbench">
          <Panel scrollable="pane" as="div" className="journal-context ui-context-pane" data-sticky>
            <JournalHeader day={day} onChange={() => {}} />
            <Skeleton variant="block" grouped />
          </Panel>
          <div className="journal-current-lesson">
            <Skeleton variant="block" grouped />
          </div>
        </div>
      </section>
    </ModuleLayout>
  );
}
