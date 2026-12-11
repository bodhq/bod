import type { FieldDefinition, RecordActionTone, Row } from "../types";

import { useId, useState } from "react";

import { i18n as moduleI18n, useTranslation } from "../../i18n/runtime";
import { addDays, dateLabel } from "../../time/school";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { SaveStatus } from "../../ui/feedback/SaveStatus";
import { Checkbox } from "../../ui/forms/Checkbox";
import { FormActions } from "../../ui/forms/FormActions";
import { DisclosureSummary } from "../../ui/layout/DisclosureSummary";
import { useRecordForm } from "../hooks/useRecordForm";
import { RecordField } from "./RecordField";

export function RecordForm({
  fields,
  initial = {},
  onSave,
  onCancel,
  label,
  submitTone,
  editing = false,
  onDirtyChange,
  useScopeDefaults = true,
  advancedFields = [],
}: {
  fields: FieldDefinition[];
  initial?: Row;
  onSave: (body: Row) => Promise<unknown>;
  onCancel: () => void;
  label?: string;
  submitTone?: RecordActionTone;
  editing?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  useScopeDefaults?: boolean;
  advancedFields?: readonly string[];
}) {
  const formId = useId();
  const advancedId = useId();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const { t } = useTranslation();
  const {
    scope,
    values,
    setValues,
    interval,
    wholeYear,
    setWholeYear,
    dirty,
    setDirty,
    save,
    change,
  } = useRecordForm({ fields, initial, onSave, editing, onDirtyChange, useScopeDefaults });
  const visibleFields = fields.filter(
    (field) => !wholeYear || !interval || !["valid_from", "valid_to"].includes(field.name),
  );
  // pole intervalu zustavaji chronologicka bez ohledu na poradi v definici evidence
  const orderPair = (start: string, end: string) => {
    const startIndex = visibleFields.findIndex((field) => field.name === start);
    const endIndex = visibleFields.findIndex((field) => field.name === end);
    if (startIndex >= 0 && endIndex >= 0 && startIndex > endIndex) {
      const [item] = visibleFields.splice(startIndex, 1);
      if (item) visibleFields.splice(endIndex, 0, item);
    }
  };
  orderPair("starts_on", "ends_on");
  orderPair("starts_at", "ends_at");
  orderPair("valid_from", "valid_to");
  const isAdvanced = (field: FieldDefinition) =>
    !field.required && advancedFields.includes(field.name);
  const additionalFields = visibleFields.filter(isAdvanced);
  const configured = additionalFields.some((field) => {
    const value = values[field.name];
    return (
      value !== undefined &&
      value !== null &&
      value !== "" &&
      value !== (field.defaultValue ?? (field.type === "boolean" ? false : ""))
    );
  });
  const renderField = (field: FieldDefinition) =>
    !editing && scope && scope.labels?.[field.name] !== undefined ? (
      <p key={field.name} className="text-sm">
        <span className="text-(--color-muted-foreground)">{field.label}: </span>
        {scope.labels?.[field.name]}
      </p>
    ) : (
      <RecordField
        key={field.name}
        field={field}
        value={values[field.name]}
        onChange={(value) => change(field.name, value)}
        applyScope={!editing}
        min={
          field.name === "ends_on"
            ? String(values.starts_on ?? "") || undefined
            : field.name === "valid_to"
              ? String(values.valid_from ?? "") || undefined
              : undefined
        }
      />
    );
  return (
    <form
      id={formId}
      className="ui-stack"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <fieldset disabled={save.isPending} className="ui-form-grid">
        {interval && (
          <div className="space-y-2">
            <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
              <Checkbox
                checked={wholeYear}
                onChange={(event) => {
                  setWholeYear(event.target.checked);
                  setDirty(true);
                  if (event.target.checked)
                    setValues((current) => ({
                      ...current,
                      valid_from: interval.start,
                      valid_to: addDays(interval.end, -1),
                    }));
                }}
              />
              {moduleI18n.t("core:copy.entireSchoolYear")}
              {interval.label}
            </label>
            <p className="text-sm text-(--color-muted-foreground)">
              {wholeYear
                ? `${dateLabel(interval.start)} – ${dateLabel(addDays(interval.end, -1))}.`
                : moduleI18n.t("core:copy.useACustomPeriodForATransfer")}
            </p>
          </div>
        )}
        {visibleFields.filter((field) => !isAdvanced(field)).map(renderField)}
        {additionalFields.length > 0 && (
          <details
            className="ui-stack"
            onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
          >
            <DisclosureSummary
              aria-label={t("records.additionalOptions")}
              aria-expanded={advancedOpen}
              aria-controls={advancedId}
              aria-disabled={save.isPending || undefined}
              tabIndex={save.isPending ? -1 : 0}
              onClick={(event) => {
                if (save.isPending) event.preventDefault();
              }}
            >
              {t(configured ? "records.additionalConfigured" : "records.additionalOptions")}
            </DisclosureSummary>
            <div id={advancedId}>
              {advancedOpen && (
                <fieldset className="ui-form-grid" aria-label={t("records.additionalOptions")}>
                  {additionalFields.map(renderField)}
                </fieldset>
              )}
            </div>
          </details>
        )}
      </fieldset>
      {save.isError && <ErrorState title={t("records.saveError")} error={save.error} />}
      <FormActions
        form={formId}
        dirty={dirty}
        submitTone={typeof submitTone === "function" ? submitTone(values) : submitTone}
        status={
          !save.isError && (
            <SaveStatus
              dirty={dirty}
              pending={save.isPending}
              saved={save.isSuccess}
              error={save.isError}
            />
          )
        }
        onCancel={onCancel}
        pending={save.isPending}
        submitLabel={save.isPending ? t("records.saving") : (label ?? t("common.save"))}
      />
    </form>
  );
}
