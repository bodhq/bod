import {
  LoadingState,
  MasterDetail,
  ModuleLayout,
  Panel,
  PanelHeader,
  useTranslation,
} from "@bod/core";
export function LoadingView() {
  const { t } = useTranslation("communication");
  return (
    <ModuleLayout title={t("pageTitle")}>
      <MasterDetail
        fill
        active={false}
        navigation={
          <Panel>
            <PanelHeader title={t("pageTitle")} />
            <LoadingState layout="list" />
          </Panel>
        }
      >
        <Panel>
          <LoadingState layout="detail" />
        </Panel>
      </MasterDetail>
    </ModuleLayout>
  );
}
