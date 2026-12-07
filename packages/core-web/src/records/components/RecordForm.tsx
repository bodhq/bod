import type { FieldDefinition, RecordActionTone, Row } from "../types";

import { useId } from "react";

import { useTranslation } from "../../i18n/runtime";
import { addDays, dateLabel } from "../../time/school";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { SaveStatus } from "../../ui/feedback/SaveStatus";
import { Checkbox } from "../../ui/forms/Checkbox";
import { FormActions } from "../../ui/forms/FormActions";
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
}) {
  const formId = useId();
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
              Celý školní rok {interval.label}
            </label>
            <p className="text-sm text-(--color-muted-foreground)">
              {wholeYear
                ? `${dateLabel(interval.start)} – ${dateLabel(addDays(interval.end, -1))}.`
                : "Vlastní období použijte například při přestupu, změně skupiny nebo kratší platnosti rozvrhu."}
            </p>
          </div>
        )}
        {visibleFields.map((field) =>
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
          ),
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
