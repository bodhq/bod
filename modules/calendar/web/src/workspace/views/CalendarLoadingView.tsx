import { LoadingState, ModuleLayout, Panel, PanelHeader, useTranslation } from "@bod/core";
export function CalendarLoadingView() {
  const { t } = useTranslation("calendar");
  return (
    <ModuleLayout title={t("pageTitle")}>
      <Panel>
        <PanelHeader title={t("pageTitle")} />
        <LoadingState layout="list" />
      </Panel>
    </ModuleLayout>
  );
}
