import {
  LoadingState,
  ModuleLayout,
  Panel,
  PanelHeader,
  useQueryValue,
  useTranslation,
} from "@bod/core";

export function LoadingView() {
  const { t } = useTranslation("forms");
  const [selected] = useQueryValue("form");
  return (
    <ModuleLayout title={t("pageTitle")}>
      <Panel>
        <PanelHeader title={t("pageTitle")} />
        <LoadingState layout={selected ? "detail" : "list"} />
      </Panel>
    </ModuleLayout>
  );
}
