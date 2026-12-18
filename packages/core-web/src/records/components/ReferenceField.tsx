import type { FieldDefinition, Row } from "../types";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { PAGE_SIZE } from "../../api/pagination";
import { useAuthUser } from "../../auth/store";
import { i18n as moduleI18n, useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Select } from "../../ui/forms/Select";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { useRecordCatalog } from "../catalog";
import { rowLabel } from "../format";
import { referenceRows } from "../hooks/useRecordOptions";
import { useReferenceNames } from "../hooks/useReferenceNames";
import { recordQueries } from "../queries";
import { useRecordScope, useReferenceOptions, useReferenceScope } from "../scope";

export function ReferenceField({
  field,
  value,
  onChange,
  disabled,
  applyScope = false,
}: {
  field: FieldDefinition;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  applyScope?: boolean;
}) {
  const { t } = useTranslation();
  const { resources } = useRecordCatalog();
  const scope = useRecordScope();
  const user = useAuthUser();
  const referenceScope = useReferenceScope();
  const referenceOptions = useReferenceOptions();
  const filter =
    referenceScope[field.reference ?? ""] ??
    (applyScope ? scope?.referenceFilters?.[field.reference ?? ""] : undefined);
  const [offset, setOffset] = useState(0);
  const source = resources.find((resource) => resource.id === field.reference);
  const labels = useReferenceNames(source?.labelReferences ?? []);
  const canRead = user?.permissions?.includes(source?.permission ?? "users.manage") ?? false;
  const options = filter
    ? source
      ? recordQueries.all(source)
      : recordQueries.directory()
    : recordQueries.page(source, offset);
  const query = useQuery<Row[]>({
    queryKey: options.queryKey,
    queryFn: options.queryFn,
    enabled: canRead,
  });
  const choices = useMemo(() => {
    const rows = referenceRows(query.data ?? [], field.referenceKey);
    if (!filter) return rows;
    const entries = Object.entries(filter);
    return rows.filter((row) => entries.every(([key, expected]) => row[key] === expected));
  }, [filter, query.data, field.referenceKey]);
  if (!canRead) {
    const options = referenceOptions[field.reference ?? ""] ?? {};
    return (
      <Select
        label={field.label}
        description={
          Object.keys(options).length
            ? moduleI18n.t("core:copy.optionsFromTheAvailableTimetable")
            : moduleI18n.t("core:copy.dataIsUnavailableForThisSelectionAsk")
        }
        value={value}
        onValueChange={(value) => onChange(value)}
        required={field.required}
        aria-invalid={field.required && !value ? true : undefined}
        disabled={disabled}
      >
        <option value="">
          {field.required ? t("records.select") : moduleI18n.t("core:copy.notSelected")}
        </option>
        {value && !options[value] && (
          <option value={value}>{moduleI18n.t("core:copy.currentValue")}</option>
        )}
        {Object.entries(options).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </Select>
    );
  }
  const rows = query.data ?? [];
  return (
    <div className="space-y-2">
      <Select
        label={field.label}
        value={value}
        onValueChange={(value) => onChange(value)}
        required={field.required}
        disabled={disabled || query.isLoading}
      >
        <option value="">
          {query.isLoading ? moduleI18n.t("core:copy.loading") : t("records.select")}
        </option>
        {value && !choices.some((row) => String(row.id ?? row.code ?? row.group_id) === value) && (
          <option value={value}>{t("records.currentReference")}</option>
        )}
        {choices.map((row) => {
          const key = String(row.id ?? row.code ?? row.group_id);
          return (
            <option key={key} value={key}>
              {source?.getLabel?.(row, labels) || rowLabel(row)}
            </option>
          );
        })}
      </Select>
      {query.isError && (
        <p role="alert" className="text-sm text-(--color-destructive)">
          {query.error.message}{" "}
          <Button variant="secondary" size="sm" onClick={() => query.refetch()}>
            {moduleI18n.t("core:copy.tryAgain")}
          </Button>
        </p>
      )}
      {!query.isLoading && !query.isError && !rows.length && (
        <p className="text-sm text-(--color-muted-foreground)">
          {source
            ? moduleI18n.t("core:copy.theResourceIsEmptyCreateTheRequired", {
                value0: source.title,
              })
            : moduleI18n.t("core:copy.thereAreNoAccountsOnThisPage")}
        </p>
      )}
      {rows.length > 0 && choices.length === 0 && (
        <p className="text-sm text-(--color-muted-foreground)">
          {moduleI18n.t("core:copy.thereAreNoRecordsForTheSelected")}
        </p>
      )}
      {!filter && (offset > 0 || rows.length === PAGE_SIZE) && (
        <div className="flex items-center gap-2 text-xs">
          <NavigationButton
            size="default"
            disabled={offset === 0 || query.isFetching}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            {moduleI18n.t("core:copy.previous")}
          </NavigationButton>
          <span>
            {offset + 1}–{offset + rows.length}
          </span>
          <NavigationButton
            size="default"
            disabled={rows.length < PAGE_SIZE || query.isFetching}
            onClick={() => setOffset(offset + PAGE_SIZE)}
          >
            {moduleI18n.t("core:copy.next")}
          </NavigationButton>
        </div>
      )}
    </div>
  );
}
