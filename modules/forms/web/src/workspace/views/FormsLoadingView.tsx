import {
  CreateButton,
  LoadingState,
  ModuleLayout,
  Panel,
  PanelHeader,
  Skeleton,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import { FormLibraryFilters } from "../../library/components/FormLibraryFilters";
import "../../styles.css";

// pri prvnim nacteni knihovny, pri obnove zachovej polozky.
export function FormLibraryPlaceholder() {
  return (
    <ul className="form-library">
      {["first", "second", "third"].map((item) => (
        <Panel as="li" surface="card" key={item} className="form-document">
          <header className="form-document-heading">
            <Skeleton variant="title" />
            <Skeleton count={2} />
          </header>
          <Skeleton />
          <Skeleton variant="control" />
        </Panel>
      ))}
    </ul>
  );
}

export function FormsLoadingView() {
  const { t } = useTranslation("forms");
  const canWrite = usePermissions()("forms.write");
  const [requested] = useQueryValue("form");
  const selected = requested === "new" && !canWrite ? "" : requested;
  return (
    <ModuleLayout title={t("pageTitle")}>
      <PanelHeader
        variant="page"
        title={selected === "new" ? t("newForm") : t("pageTitle")}
        actions={!selected && canWrite && <CreateButton disabled>{t("newForm")}</CreateButton>}
      />
      {selected ? <LoadingState layout="detail" /> : <FormLibraryFilters />}
      {!selected && <FormLibraryPlaceholder />}
    </ModuleLayout>
  );
}
