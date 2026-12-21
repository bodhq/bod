import type { FormField, FormFieldRules } from "@bod/api-client";

import { zCreateForm, zFieldCondition, zFormField, zManageVersion } from "@bod/api-client/zod.gen";

const field = zFormField.shape;
const create = zCreateForm.shape;

export const fieldTypes = field.type.options;
export const conditionOperators = zFieldCondition.shape.operator.unwrap().unwrap().options;
export const defaultOperator = zFieldCondition.shape.operator.parse(undefined);
export const defaultRequired = field.required.parse(undefined);

export const bounds = {
  minimum: field.minimum.unwrap().unwrap(),
  maximum: field.maximum.unwrap().unwrap(),
  decimal_places: field.decimal_places.unwrap().unwrap(),
  min_length: field.min_length.unwrap().unwrap(),
  max_length: field.max_length.unwrap().unwrap(),
  min_choices: field.min_choices.unwrap().unwrap(),
  max_choices: field.max_choices.unwrap().unwrap(),
  max_files: field.max_files.unwrap().unwrap(),
};

export const formLimits = {
  reason: zManageVersion.shape.reason.maxLength ?? undefined,
  optionLength: field.options.unwrap().element.maxLength ?? undefined,
  ratingLabelLength: field.rating_labels.unwrap().element.maxLength ?? undefined,
  minimumRatings: field.rating_labels.unwrap().toJSONSchema().minItems,
  title: create.title.maxLength ?? undefined,
  label: field.label.maxLength ?? undefined,
  questions: create.fields.toJSONSchema().maxItems,
  recipients: create.recipient_ids.toJSONSchema().maxItems,
  options: field.options.unwrap().toJSONSchema().maxItems,
  ratings: field.rating_labels.unwrap().toJSONSchema().maxItems,
  conditions: field.visible_when.unwrap().toJSONSchema().maxItems,
};

export function rejectedField(error: unknown) {
  const context = (error as { context?: Record<string, unknown> })?.context;
  const path = context?.path;
  const id = context?.field_id ?? (Array.isArray(path) ? path[1] : undefined);
  return typeof id === "string" ? id : undefined;
}

export type { FormFieldRules as FieldRules } from "@bod/api-client";

export function withFieldDefaults(field: FormField, rules?: FormFieldRules | null): FormField {
  if (!rules) return field;
  if (field.type === "file" && field.max_files == null)
    return { ...field, max_files: rules.default_max_files };
  const max = rules.default_text_max_length[field.type];
  return field.max_length == null && max != null ? { ...field, max_length: max } : field;
}
