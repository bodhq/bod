import type { FormField } from "@bod/api-client";
import type { FieldRules } from "../../library/field-contract";
import type { UpdateField } from "../question-rules";

import { DateRangePicker, Input, NavigationButton, Select, useTranslation } from "@bod/core";
import { Plus, X } from "lucide-react";

import {
  bounds,
  defaultOperator,
  formLimits,
  withFieldDefaults,
} from "../../library/field-contract";
import { AnswerInput } from "../../responses/components/AnswerFields";
import { operators, questionSources, validConditions, validLimits } from "../question-rules";

type Props = { defaults?: FieldRules | null; field: FormField; update: UpdateField };

export function QuestionLimits({ field, update, defaults }: Props) {
  const { t } = useTranslation("forms");
  const input = (
    key: keyof typeof bounds,
    label: string,
    placeholder?: number,
    optionCount?: number,
  ) => (
    <Input
      type="number"
      label={label}
      min={bounds[key].minValue ?? undefined}
      max={
        optionCount == null
          ? (bounds[key].maxValue ?? undefined)
          : Math.min(optionCount, bounds[key].maxValue ?? optionCount)
      }
      step={bounds[key].isInt ? 1 : "any"}
      error={
        field[key] != null && !bounds[key].safeParse(field[key]).success
          ? t("field.bounds")
          : undefined
      }
      value={field[key] ?? ""}
      placeholder={placeholder == null ? undefined : String(placeholder)}
      onChange={(event) =>
        update({ [key]: event.target.value === "" ? undefined : event.target.valueAsNumber })
      }
    />
  );
  if (field.type === "boolean" || field.type === "choice" || field.type === "rating") return null;
  const valid = validLimits(withFieldDefaults(field, defaults));
  const count = field.options?.length ?? 0;
  return (
    <>
      <details key={field.id + field.type} open={field.type === "file" || undefined}>
        <summary>{t("field.rules")}</summary>
        <div className="ui-stack">
          {field.type === "date" ? (
            <DateRangePicker
              allowOpenEnd
              allowOpenStart
              required={false}
              label={t("field.dates")}
              value={{ from: field.min_date ?? "", to: field.max_date ?? "" }}
              onChange={({ from, to }) =>
                update({ min_date: from || undefined, max_date: to || undefined })
              }
            />
          ) : (
            <div className="ui-form-grid">
              {field.type === "file" ? (
                input("max_files", t("field.files"), defaults?.default_max_files)
              ) : field.type === "number" ? (
                <>
                  {input("minimum", t("field.min"))}
                  {input("maximum", t("field.max"))}
                  {input("decimal_places", t("field.places"))}
                </>
              ) : field.type === "multiple_choice" ? (
                <>
                  {input("min_choices", t("field.minChoices"), undefined, count)}
                  {input("max_choices", t("field.maxChoices"), count, count)}
                </>
              ) : (
                <>
                  {input("min_length", t("field.minLength"))}
                  {input(
                    "max_length",
                    t("field.maxLength"),
                    defaults?.default_text_max_length[field.type],
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </details>
      {!valid && (
        <p role="alert" className="field-error">
          {t("field.bounds")}
        </p>
      )}
    </>
  );
}

export function QuestionConditions({
  fields,
  field,
  update,
  defaults,
}: Props & { fields: FormField[] }) {
  const { t } = useTranslation("forms");
  const sources = questionSources(fields, field);
  const rules = field.visible_when ?? [];
  const first = sources[0];
  const occurrences = new Map<string, number>();
  if (!first && !rules.length) return null;
  const set = (index: number, patch: Partial<(typeof rules)[number]>) =>
    update({ visible_when: rules.map((item, i) => (index === i ? { ...item, ...patch } : item)) });
  return (
    <div className="ui-stack">
      {rules.length > 0 && <strong>{t("field.visible")}</strong>}
      {rules.map((rule, index) => {
        const source = sources.find((other) => other.id === rule.field_id);
        const occurrence = occurrences.get(rule.field_id) ?? 0;
        occurrences.set(rule.field_id, occurrence + 1);
        return (
          <div key={`${rule.field_id}:${occurrence}`} className="ui-stack">
            <div className="ui-form-grid">
              <Select
                label={t("field.source")}
                value={source?.id ?? ""}
                onValueChange={(field_id) =>
                  set(index, { field_id, operator: "answered", value: undefined })
                }
              >
                {!source && <option value="">{t("value")}</option>}
                {sources.map((item) => (
                  <option data-category={t(item.type)} key={item.id} value={item.id}>
                    {item.label || t("library.blank")}
                  </option>
                ))}
              </Select>
              {source && (
                <Select
                  label={t("field.operator")}
                  value={rule.operator ?? defaultOperator}
                  onValueChange={(value) => {
                    const op = operators(source, defaults).find((op) => op === value);
                    if (op) set(index, { operator: op, value: undefined });
                  }}
                >
                  {operators(source, defaults).map((op) => (
                    <option key={op} value={op}>
                      {t(`field.${op}`)}
                    </option>
                  ))}
                </Select>
              )}
            </div>
            {source &&
              source.type !== "file" &&
              (rule.operator ?? defaultOperator) !== "answered" && (
                <AnswerInput
                  field={{
                    ...withFieldDefaults(source, defaults),
                    required: true,
                    label: t("field.value"),
                    type: source.type === "multiple_choice" ? "choice" : source.type,
                  }}
                  value={rule.value ?? undefined}
                  set={(value) => {
                    if (!Array.isArray(value)) set(index, { value });
                  }}
                />
              )}
            <NavigationButton
              size="default"
              onClick={() => update({ visible_when: rules.filter((_, i) => i !== index) })}
            >
              <X size={15} aria-hidden="true" />
              {t("field.remove")}
            </NavigationButton>
          </div>
        );
      })}
      {!validConditions(field, fields, defaults) && (
        <p role="alert" className="field-error">
          {t("field.invalidCondition")}
        </p>
      )}
      {first && (formLimits.conditions == null || rules.length < formLimits.conditions) && (
        <NavigationButton
          size="default"
          onClick={() =>
            update({ visible_when: [...rules, { field_id: first.id, operator: "answered" }] })
          }
        >
          <Plus size={16} aria-hidden="true" />
          {t("field.add")}
        </NavigationButton>
      )}
    </div>
  );
}
