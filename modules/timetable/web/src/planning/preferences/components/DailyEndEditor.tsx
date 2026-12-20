import type { Row } from "@bod/core";

import {
  Checkbox,
  DetailSection,
  Input,
  SettingsList,
  SwitchField,
  TimePicker,
  useTranslation,
} from "@bod/core";

import { dailyEndOverrides, dailyEndPriorities, dayName } from "../daily-ends";

export function DailyEndEditor({
  parameters,
  onChange,
  disabled,
  priorities = false,
}: {
  parameters: Row;
  onChange: (
    key: "latest_end_by_day" | "day_weights",
    value: Record<string, string | null> | Record<string, number>,
  ) => void;
  priorities?: boolean;
  disabled: boolean;
}) {
  const { t, i18n } = useTranslation("timetable");
  const overrides = dailyEndOverrides(parameters);
  const weights = dailyEndPriorities(parameters);
  const update = (day: number, value: string | null | undefined) => {
    const next = { ...overrides };
    if (value === undefined) delete next[String(day)];
    else next[String(day)] = value;
    onChange("latest_end_by_day", next);
  };
  const defaultEnd = String(parameters.latest_end ?? "15:00").slice(0, 5);
  return (
    <DetailSection title={t("priority.dailyEnds")}>
      <p className="field-description">{t("priority.dailyEndsHint")}</p>
      {priorities && <p className="field-description">{t("priority.dayImportanceHint")}</p>}
      <SettingsList>
        {[1, 2, 3, 4, 5, 6, 7].map((day) => {
          const enabled = Object.hasOwn(overrides, String(day));
          const value = overrides[String(day)];
          const name = dayName(day, i18n.resolvedLanguage);
          return (
            <div key={day} className="ui-stack" data-compact="true">
              <SwitchField
                label={t("priority.overrideDay", { day: name })}
                description={
                  !enabled ? t("priority.inheritedEnd", { time: defaultEnd }) : undefined
                }
                checked={enabled}
                disabled={disabled}
                onChange={(checked) => update(day, checked ? defaultEnd : undefined)}
              />
              {(enabled || (priorities && (weights[String(day)] ?? 1) > 1)) && (
                <div className="ui-form-grid">
                  {enabled && value !== null && (
                    <TimePicker
                      required
                      label={t("priority.field.latest_end")}
                      value={value?.slice(0, 5) ?? ""}
                      disabled={disabled}
                      onChange={(time) => update(day, time)}
                    />
                  )}
                  {priorities && (
                    <Input
                      type="number"
                      min={1}
                      max={10}
                      step={1}
                      required
                      label={t("priority.dayImportance")}
                      value={weights[String(day)] ?? 1}
                      disabled={disabled || (enabled && value === null)}
                      onChange={(event) => {
                        const weight = Number(event.target.value);
                        if (!Number.isInteger(weight) || weight < 1 || weight > 10) return;
                        const next = { ...weights };
                        if (weight === 1) delete next[String(day)];
                        else next[String(day)] = weight;
                        onChange("day_weights", next);
                      }}
                    />
                  )}
                  {enabled && (
                    <Checkbox
                      label={t("priority.noEndPreference")}
                      checked={value === null}
                      disabled={disabled}
                      onChange={(event) => update(day, event.target.checked ? null : defaultEnd)}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </SettingsList>
    </DetailSection>
  );
}
