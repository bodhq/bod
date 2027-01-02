import type { usePublishedSchedule } from "../hooks/usePublishedSchedule";

import {
  ChoiceGroup,
  dateLabel,
  Select,
  SettingRow,
  SettingsList,
  useTranslation,
} from "@bod/core";

// pro ovladani zverejneneho rozvrhu, neaplikuj na rozpracovany navrh.
export function PublishedControls({
  model,
  settings = false,
  disabled = false,
}: {
  model: ReturnType<typeof usePublishedSchedule>;
  settings?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation("timetable");
  const { template, query, week, setVersion, setWeek } = model;
  if (!template) return null;
  const variants = query.data ?? [];
  const weeks = template.cycle_weeks;
  if (variants.length < 2 && weeks.length < 2) return null;

  const variantLabel = t("permanent.variant");
  const weekLabel = t("permanent.weeks");
  const options = [
    { value: "", label: t("permanent.allWeeks") },
    ...weeks.map((item) => ({ value: item.id, label: item.code })),
  ];
  const variantControl = variants.length > 1 && (
    <Select
      label={settings ? undefined : variantLabel}
      aria-label={variantLabel}
      disabled={disabled}
      value={template.version.id}
      onValueChange={(value) => {
        setVersion(value);
        setWeek("");
      }}
    >
      {variants.map((item) => (
        <option value={item.version.id} key={item.version.id}>
          {item.version.name}
          {item.version.valid_from ? `, ${dateLabel(item.version.valid_from)}` : ""}
        </option>
      ))}
    </Select>
  );
  const weekControl =
    weeks.length > 1 &&
    (weeks.length > 3 ? (
      <Select aria-label={weekLabel} value={week} onValueChange={setWeek} disabled={disabled}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    ) : (
      <ChoiceGroup
        variant={settings ? "default" : "filter"}
        stretch={settings}
        disabled={disabled}
        label={weekLabel}
        value={week}
        onChange={setWeek}
        options={options}
      />
    ));
  if (!settings)
    return (
      <div className="schedule-tools-extra">
        {variantControl}
        {weekControl}
      </div>
    );
  return (
    <SettingsList>
      {variantControl && <SettingRow title={variantLabel}>{variantControl}</SettingRow>}
      {weekControl && <SettingRow title={weekLabel}>{weekControl}</SettingRow>}
    </SettingsList>
  );
}
