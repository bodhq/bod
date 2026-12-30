import type { ReactNode } from "react";
import type { useFormLibrary } from "../hooks/useFormLibrary";

import {
  ChoiceGroup,
  Input,
  PanelToolbar,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import { formFilters } from "../filters";

// stejny radek pri nacitani i po nem. bez modelu rezervuje misto bez aktivnich ovladacu.
export function FormLibraryFilters({
  actions,
  model,
}: {
  actions?: ReactNode;
  model?: ReturnType<typeof useFormLibrary>;
}) {
  const { t } = useTranslation("forms");
  const can = usePermissions();
  const filters = formFilters(can);

  const [search] = useQueryValue("search");
  const [filter] = useQueryValue("filter");
  return (
    <PanelToolbar actions={actions}>
      <Input
        disabled={!model}
        type="search"
        aria-label={t("findRecord")}
        placeholder={t("findRecord")}
        fieldWidth="standard"
        value={model?.search ?? search}
        onChange={(event) => model?.setSearch(event.target.value, {}, { replace: true })}
      />
      <ChoiceGroup
        disabled={!model}
        variant="filter"
        layout="grid"
        label={t("filterLabel")}
        value={model?.filter ?? filters.resolve(filter)}
        onChange={(value) => model?.setFilter(value)}
        options={filters.options}
      />
    </PanelToolbar>
  );
}
