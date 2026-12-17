import {
  LoadingState,
  ModuleLayout,
  Panel,
  PanelHeader,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import "../../styles.css";

export function AssignmentBoardPlaceholder() {
  return (
    <div className="ui-stack">
      {["active", "past"].map((id) => (
        <Panel key={id}>
          <LoadingState layout="detail" />
        </Panel>
      ))}
    </div>
  );
}

export function AssignmentsLoadingView() {
  const { t } = useTranslation("assignments");
  const [selected] = useQueryValue("assignment");
  return (
    <ModuleLayout title={t("pageTitle")}>
      <Panel className="ui-stack">
        <PanelHeader title={t("pageTitle")} />
        {selected && <LoadingState layout="detail" />}
      </Panel>
      {!selected && <AssignmentBoardPlaceholder />}
    </ModuleLayout>
  );
}
