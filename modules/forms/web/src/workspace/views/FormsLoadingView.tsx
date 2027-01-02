import {
  CreateButton,
  ModuleLayout,
  Panel,
  PanelHeader,
  Skeleton,
  usePermissions,
  useTranslation,
} from "@bod/core";

import { FormLibraryFilters } from "../../library/components/FormLibraryFilters";
import "../../styles.css";

// pri prvnim nacteni knihovny, pri obnove zachovej polozky.
export function FormLibraryPlaceholder() {
  return (
    <ul className="ui-catalog form-library">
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
  return (
    <ModuleLayout title={t("pageTitle")}>
      <PanelHeader variant="page" title={t("pageTitle")} description={t("listHint")} />
      {
        <FormLibraryFilters
          actions={canWrite && <CreateButton disabled>{t("newForm")}</CreateButton>}
        />
      }
      {<FormLibraryPlaceholder />}
    </ModuleLayout>
  );
}
