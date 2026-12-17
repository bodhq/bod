import { LoadingState, ModuleLayout, Panel, PanelHeader, useTranslation } from "@bod/core";
export function GradingLoadingView() {
  const { t } = useTranslation("grading");
  return (
    <ModuleLayout title={t("pageTitle")}>
      <Panel>
        <PanelHeader title={t("pageTitle")} />
        <LoadingState layout="inline" />
      </Panel>
      <Panel>
        <LoadingState layout="list" />
      </Panel>
    </ModuleLayout>
  );
}
