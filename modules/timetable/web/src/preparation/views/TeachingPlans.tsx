import type { ResourceDefinition } from "@bod/core";

import {
  Badge,
  BadgeGroup,
  ChoiceGroup,
  ClearFiltersButton,
  DateText,
  EmptyState,
  Input,
  NavigationButton,
  PanelToolbar,
  RecordRow,
  ResourceManager,
  rowLabel,
  Stack,
  textMatcher,
  useTranslation,
  ValueText,
} from "@bod/core";
import { ArrowRight } from "lucide-react";
import { useState } from "react";

export function TeachingPlans({
  resource,
  yearId,
  selected,
  onOpen,
  onCreate,
}: {
  resource: ResourceDefinition;
  yearId: string;
  selected: string;
  onOpen: (id: string) => void;
  onCreate: () => void;
}) {
  const { t } = useTranslation("timetable");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "editable" | "locked">("all");
  if (!yearId) return <EmptyState title={t("planner.needYear")} />;
  return (
    <ResourceManager
      resource={resource}
      bound={{ school_year_id: yearId }}
      searchMode="none"
      createLabel={t("planner.createPlan")}
      onCreate={onCreate}
      renderList={(rows, menu) => {
        const matches = textMatcher(search, "words");
        const visible = rows.filter(
          (row) =>
            matches(rowLabel(row)) &&
            (status === "all" || !!row.frozen_at === (status === "locked")),
        );
        const current = visible.find((row) => row.id === selected);
        const ordered = current ? [current, ...visible.filter((row) => row !== current)] : visible;
        return (
          <Stack>
            {(rows.length > 1 || search || status !== "all") && (
              <PanelToolbar>
                <Input
                  type="search"
                  fieldWidth="standard"
                  aria-label={t("planner.searchPlans")}
                  placeholder={t("planner.searchPlans")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <ChoiceGroup
                  variant="filter"
                  layout="scroll"
                  label={t("planner.planFilter")}
                  value={status}
                  onChange={setStatus}
                  options={[
                    { value: "all", label: t("planner.allPlans") },
                    { value: "editable", label: t("planner.editablePlans") },
                    { value: "locked", label: t("planner.frozenPlans") },
                  ]}
                />
              </PanelToolbar>
            )}
            {!ordered.length ? (
              <EmptyState
                title={t("planner.noMatchingPlans")}
                action={
                  <ClearFiltersButton
                    onClick={() => {
                      setSearch("");
                      setStatus("all");
                    }}
                  >
                    {t("planner.resetPlans")}
                  </ClearFiltersButton>
                }
              />
            ) : (
              <ul className="ui-plain-list">
                {ordered.map((row) => {
                  const name = rowLabel(row);
                  return (
                    <RecordRow
                      key={String(row.id)}
                      title={name}
                      badge={
                        (row === current || !!row.frozen_at) && (
                          <BadgeGroup>
                            {row === current && (
                              <Badge kind="status" tone="success">
                                {t("planner.selectedPlan")}
                              </Badge>
                            )}
                            {!!row.frozen_at && <Badge kind="locked">{t("planner.locked")}</Badge>}
                          </BadgeGroup>
                        )
                      }
                      metadata={
                        <>
                          {typeof row.cycle_anchor_monday === "string" && (
                            <ValueText kind="date">
                              {t("planner.cycleStart")} <DateText value={row.cycle_anchor_monday} />
                            </ValueText>
                          )}
                          {typeof row.created_at === "string" && (
                            <ValueText>
                              {t("planner.planCreated")} <DateText value={row.created_at} />
                            </ValueText>
                          )}
                        </>
                      }
                      actions={
                        <>
                          <NavigationButton size="default" onClick={() => onOpen(String(row.id))}>
                            {t("planner.openPlanInputs")}
                            <span className="sr-only"> {name}</span>
                            <ArrowRight size={16} aria-hidden="true" />
                          </NavigationButton>
                          {menu(row)}
                        </>
                      }
                    />
                  );
                })}
              </ul>
            )}
          </Stack>
        );
      }}
    />
  );
}
