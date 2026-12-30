import type { ReactNode } from "react";
import type { useTeachingLoads } from "../hooks/useTeachingLoads";

import { ChoiceGroup, Input, NavigationButton, Select, useTranslation } from "@bod/core";
import { FilterX } from "lucide-react";

import "./loads.css";

export function TeachingLoadFilters({
  model,
  actions,
}: {
  actions?: ReactNode;
  model: Pick<
    ReturnType<typeof useTeachingLoads>,
    | "filtered"
    | "clearFilters"
    | "missing"
    | "matchingCount"
    | "incompleteOnly"
    | "setIncompleteOnly"
    | "search"
    | "setSearch"
    | "teacher"
    | "setTeacher"
    | "group"
    | "setGroup"
    | "groupOptions"
    | "teacherTotals"
  >;
}) {
  const { t } = useTranslation("timetable");

  const {
    missing,
    matchingCount,
    incompleteOnly,
    setIncompleteOnly,
    search,
    setSearch,
    teacher,
    setTeacher,
    group,
    setGroup,
    groupOptions,
    teacherTotals,
  } = model;
  return (
    <div className="load-filter-container">
      <div className="ui-filter-surface load-controls">
        <div className="load-filters">
          <Input
            type="search"
            aria-label={t("loads.search")}
            placeholder={t("loads.search")}
            aria-description={t("loads.searchPlaceholder")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            searchable
            aria-label={t("loads.groupScope")}
            value={group}
            onValueChange={setGroup}
          >
            <option value="">{t("loads.allGroups")}</option>
            {groupOptions.map(({ id, label, category }) => (
              <option data-category={category} key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>

          <Select
            searchable
            aria-label={t("loads.teacher")}
            value={teacher}
            onValueChange={setTeacher}
          >
            <option value="">{t("loads.allTeachers")}</option>
            {teacherTotals.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
          <div className="load-status">
            <ChoiceGroup
              label={t("loads.status")}
              variant="filter"
              layout="grid"
              stretch
              value={incompleteOnly ? "missing" : "all"}
              onChange={(value) => setIncompleteOnly(value === "missing")}
              options={[
                { value: "all", label: t("loads.count", { count: matchingCount }) },
                {
                  value: "missing",
                  label: t("loads.missingCount", { count: missing }),
                  tone: missing ? "warning" : undefined,
                },
              ]}
            />
            <NavigationButton
              disabled={!model.filtered}
              aria-label={t("loads.reset")}
              title={t("loads.reset")}
              onClick={model.clearFilters}
            >
              <FilterX size={16} aria-hidden="true" />
            </NavigationButton>
          </div>
        </div>
        {actions && <div className="load-actions">{actions}</div>}
      </div>
    </div>
  );
}
