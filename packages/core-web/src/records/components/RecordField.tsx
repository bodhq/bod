import type { FieldDefinition } from "../types";

import { i18n as moduleI18n, useTranslation } from "../../i18n/runtime";
import { Checkbox } from "../../ui/forms/Checkbox";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { DatePicker } from "../../ui/forms/DatePicker";
import { DateTimePicker, TimePicker } from "../../ui/forms/DateTimePicker";
import { Input } from "../../ui/forms/Input";
import { Select } from "../../ui/forms/Select";
import { Textarea } from "../../ui/forms/Textarea";
import { isTextField } from "../fields";
import { valueLabels } from "../format";
import { ParametersField } from "./ParametersField";
import { ReferenceField } from "./ReferenceField";

export function RecordField({
  field,
  value,
  onChange,
  applyScope,
  min,
}: {
  field: FieldDefinition;
  value: unknown;
  onChange: (value: unknown) => void;
  applyScope?: boolean;
  min?: number | string;
}) {
  const { t } = useTranslation();
  if (field.control) return <field.control value={value} onChange={onChange} label={field.label} />;
  if (field.reference)
    return (
      <ReferenceField
        field={field}
        value={String(value ?? "")}
        onChange={onChange}
        applyScope={applyScope}
      />
    );
  if (field.type === "boolean")
    return (
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />
        {field.label}
      </label>
    );
  const options =
    field.options ??
    (field.name === "day_of_week" ? ["1", "2", "3", "4", "5", "6", "7"] : undefined);
  if (options && !field.searchable && options.length <= 4)
    return (
      <fieldset className="ui-field">
        <legend className="text-sm font-medium mb-2">{field.label}</legend>
        <ChoiceGroup
          label={field.label}
          value={String(value ?? "")}
          onChange={onChange}
          required={field.required}
          options={[
            ...(!field.required ? [{ value: "", label: t("records.noSelection") }] : []),
            ...options.map((option) => ({
              value: option,
              label: field.optionLabels?.[option] ?? valueLabels[option] ?? option,
              tone: field.optionTones?.[option],
            })),
          ]}
        />
      </fieldset>
    );
  if (options)
    return (
      <Select
        searchable={field.searchable}
        label={field.label}
        value={String(value ?? "")}
        required={field.required}
        onValueChange={(value) => onChange(value)}
      >
        <option value="">{t("records.select")}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {field.name === "day_of_week"
              ? [
                  moduleI18n.t("core:copy.monday"),
                  moduleI18n.t("core:copy.tuesday"),
                  moduleI18n.t("core:copy.wednesday"),
                  moduleI18n.t("core:copy.thursday"),
                  moduleI18n.t("core:copy.friday"),
                  moduleI18n.t("core:copy.saturday"),
                  moduleI18n.t("core:copy.sunday"),
                ][Number(option) - 1]
              : (field.optionLabels?.[option] ?? valueLabels[option] ?? option)}
          </option>
        ))}
      </Select>
    );
  if (field.type === "date")
    return (
      <DatePicker
        label={field.label}
        value={String(value ?? "")}
        onChange={onChange}
        required={field.required}
        min={typeof min === "string" ? min : undefined}
      />
    );
  if (field.type === "date-time" || field.type === "time") {
    const Picker = field.type === "time" ? TimePicker : DateTimePicker;
    return (
      <Picker
        label={field.label}
        value={String(value ?? "")}
        onChange={onChange}
        required={field.required}
      />
    );
  }
  if (field.type === "object")
    return <ParametersField label={field.label} value={value} onChange={onChange} />;
  if (isTextField(field.name))
    return (
      <Textarea
        label={field.label}
        value={String(value ?? "")}
        onChange={(event) => onChange(event.target.value)}
        required={field.required}
        maxLength={field.maxLength}
      />
    );
  return (
    <Input
      label={field.label}
      type={
        field.type === "email"
          ? "email"
          : ["integer", "number"].includes(field.type)
            ? "number"
            : "text"
      }
      step={field.type === "number" ? "any" : undefined}
      value={String(value ?? "")}
      onChange={(event) => onChange(event.target.value)}
      required={field.required}
      maxLength={field.maxLength}
      pattern={
        field.type === "uuid"
          ? "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
          : undefined
      }
      min={min ?? field.min ?? (field.name === "position" ? 1 : undefined)}
      max={field.max}
    />
  );
}
