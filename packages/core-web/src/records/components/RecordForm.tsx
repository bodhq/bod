import type { FieldDefinition, RecordActionTone, Row } from "../types";

import { useId, useState } from "react";

import { i18n as moduleI18n, useTranslation } from "../../i18n/runtime";
import { addDays, dateLabel } from "../../time/school";
import { SaveStatus } from "../../ui/feedback/SaveStatus";
import { Checkbox } from "../../ui/forms/Checkbox";
import { DateRangePicker, type DateRangeValue } from "../../ui/forms/DateRangePicker";
import { DateTimeRangePicker, TimeRangePicker } from "../../ui/forms/DateTimeRangePicker";
import { FormActions } from "../../ui/forms/FormActions";
import { DisclosureSummary } from "../../ui/layout/DisclosureSummary";
import { SupportingText } from "../../ui/layout/Flow";
import { FormGrid } from "../../ui/layout/FormGrid";
import { recordRanges } from "../fields";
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
  const scoped = (field: FieldDefinition) => !editing && scope?.labels?.[field.name] !== undefined;
  const ranges = recordRanges(visibleFields.filter((field) => !scoped(field)));
  const ends = new Set(ranges.values());
  const controls = visibleFields.filter((field) => !ends.has(field));
  const isAdvanced = (field: FieldDefinition) =>
    !field.required && !ranges.get(field.name)?.required && advancedFields.includes(field.name);
  const additionalFields = controls.filter(isAdvanced);
  const configured = additionalFields
    .flatMap((field) => {
      const end = ranges.get(field.name);
      return end ? [field, end] : [field];
    })
    .some((field) => {
      const value = values[field.name];
      return (
        value !== undefined &&
        value !== null &&
        value !== "" &&
        value !== (field.defaultValue ?? (field.type === "boolean" ? false : ""))
      );
    });
  const renderField = (field: FieldDefinition) => {
    const end = ranges.get(field.name);
    if (end) {
      const props = {
        required: field.required || end.required,
        value: { from: String(values[field.name] ?? ""), to: String(values[end.name] ?? "") },
        onChange: ({ from, to }: DateRangeValue) => {
          setDirty(true);
          setValues((previous) => ({ ...previous, [field.name]: from, [end.name]: to }));
        },
      };
      if (field.type === "time") return <TimeRangePicker key={field.name} {...props} />;
      if (field.type === "date-time") return <DateTimeRangePicker key={field.name} {...props} />;
      return (
        <DateRangePicker
          key={field.name}
          {...props}
          label={t(field.name === "valid_from" ? "date.validity" : "date.range")}
          allowOpenEnd={!end.required}
          allowOpenStart={!field.required}
        />
      );
    }
    return scoped(field) && scope ? (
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
  };
  return (
    <form
      id={formId}
      className="ui-stack"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <FormGrid as="fieldset" disabled={save.isPending}>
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
            <SupportingText>
              {wholeYear
                ? `${dateLabel(interval.start)} – ${dateLabel(addDays(interval.end, -1))}.`
                : moduleI18n.t("core:copy.useACustomPeriodForATransfer")}
            </SupportingText>
          </div>
        )}
        {controls.filter((field) => !isAdvanced(field)).map(renderField)}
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
                <FormGrid as="fieldset" aria-label={t("records.additionalOptions")}>
                  {additionalFields.map(renderField)}
                </FormGrid>
              )}
            </div>
          </details>
        )}
      </FormGrid>
      <FormActions
        form={formId}
        dirty={dirty}
        submitTone={typeof submitTone === "function" ? submitTone(values) : submitTone}
        status={
          <SaveStatus
            dirty={dirty}
            pending={save.isPending}
            saved={save.isSuccess}
            error={save.error}
          />
        }
        onCancel={onCancel}
        pending={save.isPending}
        submitLabel={label ?? t("common.save")}
      />
    </form>
  );
}
