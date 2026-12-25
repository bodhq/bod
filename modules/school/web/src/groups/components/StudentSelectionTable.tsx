import type { Row } from "@bod/core";

import {
  Checkbox,
  ClearFiltersButton,
  DataTable,
  EmptyState,
  Input,
  NavigationButton,
  rowLabel,
  Select,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";

import { gradeCategory } from "../grade-category";
import { type StudentSelectionOptions, useStudentSelection } from "../hooks/useStudentSelection";
import { groupCategory } from "../membership";
import { StudentIdentifier } from "./StudentIdentifier";

export function StudentSelectionTable(props: StudentSelectionOptions) {
  const { classes, specializations, context, selected, onChange } = props;
  const { t } = useTranslation("school");
  const [expanded, setExpanded] = useState(false);
  const {
    advancedCount,
    filters,
    resetFilters,
    sort,
    change,
    roster,
    rows,
    available,
    all,
    some,
    selectFiltered,
    sortBy,
    selectedOutside,
  } = useStudentSelection(props);
  const removeFiltered = () => onChange(selected.filter((id) => !available.includes(id)));
  const values = (ids: string[], records: Row[]) => (
    <ValueGroup>
      {ids.map((id) => (
        <ValueText key={id}>
          {records.find((row) => String(row.id) === id)
            ? rowLabel(records.find((row) => String(row.id) === id) ?? {})
            : t("selection.unavailable")}
        </ValueText>
      ))}
    </ValueGroup>
  );
  return (
    <section className="ui-stack" data-compact="true" aria-label={t("selection.title")}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <Input
            type="search"
            label={t("selection.search")}
            placeholder={t("selection.studentSearch")}
            value={filters.search}
            onChange={(event) => change("search", event.target.value)}
          />
        </div>
        <Select
          fieldWidth="short"
          label={t("selection.class")}
          value={filters.classId}
          onValueChange={(value) => change("classId", value)}
        >
          <option value="">{t("selection.allClasses")}</option>
          {classes.map((row) => (
            <option data-category={gradeCategory(row)} key={String(row.id)} value={String(row.id)}>
              {rowLabel(row)}
            </option>
          ))}
        </Select>
        <NavigationButton
          size="default"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          {t("groups.filters")}
          {advancedCount > 0 && ` (${advancedCount})`}
        </NavigationButton>
      </div>
      {expanded && (
        <div className="ui-form-grid" data-layout="filters">
          <Select
            label={t("selection.specialization")}
            value={filters.specializationId}
            onValueChange={(value) => change("specializationId", value)}
          >
            <option value="">{t("selection.allSpecializations")}</option>
            <option value="none">{t("selection.noSpecialization")}</option>
            {specializations.map((row) => (
              <option key={String(row.id)} value={String(row.id)}>
                {rowLabel(row)}
              </option>
            ))}
          </Select>
          <Select
            label={t("selection.group")}
            value={filters.groupId}
            onValueChange={(value) => change("groupId", value)}
          >
            <option value="">{t("selection.allGroups")}</option>
            <option value="none">{t("selection.noGroup")}</option>
            {context.groups.map((row) => (
              <option
                data-category={groupCategory(row)}
                key={String(row.id)}
                value={String(row.id)}
              >
                {rowLabel(row)}
              </option>
            ))}
          </Select>
          <Select
            label={t("selection.enrollment")}
            value={filters.enrollment}
            onValueChange={(value) => change("enrollment", value)}
          >
            <option value="enrolled">{t("selection.enrolled")}</option>
            <option value="unassigned">{t("selection.unassigned")}</option>
            <option value="all">{t("selection.allStudents")}</option>
          </Select>
          <Select
            label={t("selection.studentStatus")}
            value={filters.status}
            onValueChange={(value) => change("status", value)}
          >
            <option value="active">{t("selection.active")}</option>
            <option value="inactive">{t("selection.inactive")}</option>
            <option value="all">{t("selection.allStudents")}</option>
          </Select>
          <Select
            label={t("selection.sort")}
            value={sort.field}
            onValueChange={(value) => sortBy(value as typeof sort.field)}
          >
            <option value="name">{t("selection.sortName")}</option>
            <option value="classIds">{t("selection.sortClass")}</option>
            <option value="specializationIds">{t("selection.sortSpecialization")}</option>
          </Select>
          <Checkbox
            label={t("selection.descending")}
            checked={sort.descending}
            onChange={() => sortBy(sort.field)}
          />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Checkbox
          label={t("selection.selectedOnly", { count: selected.length })}
          checked={filters.selectedOnly}
          onChange={(event) => change("selectedOnly", event.target.checked)}
        />
        <Checkbox
          label={t("selection.addFiltered", { count: available.length })}
          disabled={!available.length}
          checked={all}
          ref={(node) => {
            if (node) node.indeterminate = some && !all;
          }}
          onChange={(event) => (event.target.checked ? selectFiltered() : removeFiltered())}
        />
        {(advancedCount > 0 || filters.search || filters.classId || filters.selectedOnly) && (
          <ClearFiltersButton onClick={resetFilters}>
            {t("selection.clearFilters")}
          </ClearFiltersButton>
        )}{" "}
        {some && !all && (
          <NavigationButton
            size="default"
            aria-label={t("selection.removeFiltered")}
            onClick={removeFiltered}
          >
            {t("selection.removeFiltered")}
          </NavigationButton>
        )}
        {selected.length > 0 && (
          <NavigationButton
            size="default"
            aria-label={t("selection.clearSelection")}
            onClick={() => onChange([])}
          >
            {t("selection.clearSelection")}
          </NavigationButton>
        )}
      </div>
      <div role="status" className="text-sm text-(--color-muted-foreground)">
        {t("selection.summary", {
          visible: rows.length,
          total: roster.length,
          selected: selected.length,
        })}
        {selectedOutside > 0 && <p>{t("selection.outside", { count: selectedOutside })}</p>}
      </div>
      <DataTable
        label={t("selection.title")}
        rows={rows}
        getKey={(row) => row.id}
        columns={[
          {
            key: "student",
            label: t("selection.student"),
            render: (row) => (
              <div className="flex flex-wrap items-center gap-2">
                <Checkbox
                  label={row.name}
                  aria-label={t("selection.selectStudent", {
                    name: [row.name, row.identifier].filter(Boolean).join(", "),
                  })}
                  disabled={!row.active}
                  checked={selected.includes(row.id)}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...new Set([...selected, row.id])]
                        : selected.filter((id) => id !== row.id),
                    )
                  }
                />
                <StudentIdentifier value={row.identifier} />
                {!row.active && <ValueText>{t("selection.inactive")}</ValueText>}
              </div>
            ),
          },
          {
            key: "class",
            label: t("selection.class"),
            render: (row) => values(row.classIds, classes),
          },
          {
            key: "specialization",
            label: t("selection.specialization"),
            render: (row) => values(row.specializationIds, specializations),
          },
          {
            key: "groups",
            label: t("selection.memberships"),
            render: (row) => values(row.groupIds, context.groups),
          },
        ]}
      />
      {!rows.length && <EmptyState title={t("selection.empty")} />}
      <p className="text-sm text-(--color-muted-foreground)">{t("selection.hint")}</p>
    </section>
  );
}
