import { LoadingState, ModuleLayout, Panel, PanelHeader, useTranslation } from "@bod/core";
export function LoadingView() {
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
