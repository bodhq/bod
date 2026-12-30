import type { Ref } from "react";

import {
  Button,
  ChoiceGroup,
  CreateButton,
  Input,
  Panel,
  PanelHeader,
  PanelToolbar,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

// zachovej vysku zahlavi i pri cekani na prvni vysledky.
export function ResourceCatalogHeader({
  searchRef,
  onCreate,
  byTime,
  showFilters,
}: {
  searchRef?: Ref<HTMLInputElement>;
  onCreate?: () => void;
  byTime?: () => void;
  showFilters: boolean;
}) {
  const can = usePermissions();
  const canBook = can("reservations.use");
  const { t } = useTranslation("reservations");
  const [query, setQuery] = useQueryValue("resourceSearch");
  const [kind, setKind] = useQueryValue("kind", "all");
  return (
    <Panel stack>
      <PanelHeader
        variant="page"
        title={t("chooseResource")}
        description={canBook ? t("resourceHint") : t("catalogHint")}
      />
      <PanelToolbar
        actions={
          <>
            {can("reservations.manage") && (
              <CreateButton variant="secondary" disabled={!onCreate} onClick={onCreate}>
                {t("newResource")}
              </CreateButton>
            )}
            {canBook && (
              <Button disabled={!byTime} onClick={byTime}>
                {t("findTime")}
              </Button>
            )}
          </>
        }
      >
        {showFilters && (
          <>
            <Input
              ref={searchRef}
              type="search"
              fieldWidth="standard"
              aria-label={t("resourceSearch")}
              placeholder={t("resourceSearch")}
              value={query}
              onChange={(event) => setQuery(event.target.value, {}, { replace: true })}
            />
            <ChoiceGroup
              label={t("kind")}
              value={kind}
              onChange={setKind}
              variant="filter"
              layout="grid"
              options={["all", "room", "equipment"].map((item) => ({
                value: item,
                label: t(
                  item === "room" ? "room" : item === "equipment" ? "equipment" : "allResources",
                ),
              }))}
            />
          </>
        )}
      </PanelToolbar>
    </Panel>
  );
}
