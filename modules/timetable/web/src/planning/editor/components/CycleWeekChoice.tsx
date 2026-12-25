import type { VersionOverview } from "@bod/api-client/types.gen";

import { ChoiceGroup, Select, useTranslation } from "@bod/core";

// pro volbu tydne cyklu, nezamenuj s kalendarnim tydnem.
export function CycleWeekChoice({
  weeks,
  value,
  onChange,
}: {
  weeks: VersionOverview["cycle_weeks"];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("timetable");
  return (
    weeks.length > 1 &&
    (weeks.length <= 3 ? (
      <ChoiceGroup
        variant="filter"
        showLabel
        label={t("studio.week")}
        value={value}
        options={weeks.map((row) => ({
          value: row.id,
          label: t("loads.week", { code: row.code }),
          content: row.code,
        }))}
        onChange={onChange}
      />
    ) : (
      <Select label={t("studio.week")} value={value} onValueChange={onChange}>
        {weeks.map((row) => (
          <option key={row.id} value={row.id}>
            {row.code}
            {row.name ? `, ${row.name}` : ""}
          </option>
        ))}
      </Select>
    ))
  );
}
