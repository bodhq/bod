import {
  AsyncList,
  DayNavigator,
  isSchoolDate,
  ModuleLayout,
  Panel,
  PanelHeader,
  RecordRow,
  today,
  useAuthUser,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import { ClassbookNavigation } from "../components/ClassbookNavigation";
import { classbookViews } from "../navigation";

export function ClassbookLoadingView() {
  const { t } = useTranslation("classbook");
  const [selectedDay] = useQueryValue("den");
  const [view] = useQueryValue("view");
  const user = useAuthUser();
  const can = usePermissions();
  const day = isSchoolDate(selectedDay) ? selectedDay : today();
  const role = user?.active_context ?? user?.active_role;
  const personal = ["student", "parent"].includes(role ?? "");
  const views = classbookViews(can, role);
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
        <Panel className="ui-stack">
          <PanelHeader variant="page" title={current?.title} />
          <AsyncList
            state={{ status: "loading" }}
            onRetry={() => {}}
            label={t("navigation.personal")}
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
      <Panel className="ui-stack">
        <PanelHeader variant="page" title={t("journal.context")} />
        <DayNavigator value={day} onChange={() => {}} />
        <AsyncList
          state={{ status: "loading" }}
          onRetry={() => {}}
          label={t("navigation.title")}
          empty={null}
          getKey={() => ""}
        >
          {() => <RecordRow pending />}
        </AsyncList>
      </Panel>
    </ModuleLayout>
  );
}
