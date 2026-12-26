import type { useFormLibrary } from "../hooks/useFormLibrary";

import {
  ChoiceGroup,
  Input,
  PanelToolbar,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

// stejny radek pri nacitani i po nem. bez modelu rezervuje misto bez aktivnich ovladacu.
export function FormLibraryFilters({ model }: { model?: ReturnType<typeof useFormLibrary> }) {
  const { t } = useTranslation("forms");
  const can = usePermissions();
  const canWrite = can("forms.write");

  const [search] = useQueryValue("search");
  const [filter] = useQueryValue("filter", canWrite ? "managed" : "inbox");
  return (
    <PanelToolbar>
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
        layout="scroll"
        stretch={false}
        label={t("filterLabel")}
        value={model?.filter ?? filter}
        onChange={(value) => model?.setFilter(value)}
        options={[
          { value: "inbox", label: t("library.toAnswer") },
          { value: "answered", label: t("library.answered") },
          ...(canWrite ? [{ value: "managed", label: t("library.managed") }] : []),
          { value: "all", label: t("all") },
        ]}
      />
    </PanelToolbar>
  );
}
