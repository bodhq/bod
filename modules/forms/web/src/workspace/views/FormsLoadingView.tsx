import {
  LoadingState,
  ModuleLayout,
  Panel,
  PanelHeader,
  Skeleton,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import "../../styles.css";

export function FormLibraryPlaceholder() {
  return (
    <ul className="form-library">
      {["first", "second", "third"].map((item) => (
        <Panel as="li" surface="card" key={item} className="form-document">
          <Skeleton variant="title" />
          <Skeleton count={3} />
          <Skeleton variant="control" />
        </Panel>
      ))}
    </ul>
  );
}

export function FormsLoadingView() {
  const { t } = useTranslation("forms");
  const [selected] = useQueryValue("form");
  return (
    <ModuleLayout title={t("pageTitle")}>
      <Panel>
        <PanelHeader title={t("pageTitle")} />
        {selected ? <LoadingState layout="detail" /> : <Skeleton variant="control" />}
      </Panel>
      {!selected && <FormLibraryPlaceholder />}
    </ModuleLayout>
  );
}
