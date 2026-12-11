import type { FieldDefinition } from "../types";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { PAGE_SIZE } from "../../api/pagination";
import { useAuthUser } from "../../auth/store";
import { i18n as moduleI18n, useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Select } from "../../ui/forms/Select";
import { listAllRows, listRows, userOptions, workspaceKey } from "../api";
import { useRecordCatalog } from "../catalog";
import { rowLabel } from "../format";
import { useReferenceNames } from "../hooks";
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
  const query = useQuery({
    queryKey: [...workspaceKey, "reference", field.reference, offset, filter],
    queryFn: ({ signal }) =>
      source
        ? filter
          ? listAllRows(source, signal)
          : listRows(source, offset, signal)
        : userOptions(offset, signal),
    enabled: canRead,
  });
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
  const choices = filter
    ? rows.filter((row) => Object.entries(filter).every(([key, expected]) => row[key] === expected))
    : rows;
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
          <Button
            size="sm"
            variant="secondary"
            disabled={offset === 0 || query.isFetching}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            {moduleI18n.t("core:copy.previous")}
          </Button>
          <span>
            {offset + 1}–{offset + rows.length}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={rows.length < PAGE_SIZE || query.isFetching}
            onClick={() => setOffset(offset + PAGE_SIZE)}
          >
            {moduleI18n.t("core:copy.next")}
          </Button>
        </div>
      )}
    </div>
  );
}
