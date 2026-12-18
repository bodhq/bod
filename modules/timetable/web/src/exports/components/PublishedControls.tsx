import type { usePublishedSchedule } from "../hooks/usePublishedSchedule";

import { ChoiceGroup, dateLabel, Select, useTranslation } from "@bod/core";
export function PublishedControls({ model }: { model: ReturnType<typeof usePublishedSchedule> }) {
  const { t } = useTranslation("timetable");
  const { template, query, week, setVersion, setWeek } = model;
  if (!template) return null;
  return (
    <>
      {(query.data?.length ?? 0) > 1 && (
        <Select
          label={t("permanent.variant")}
          value={template.version.id}
          onValueChange={(value) => {
            setVersion(value);
            setWeek("");
          }}
        >
          {query.data?.map((item) => (
            <option value={item.version.id} key={item.version.id}>
              {item.version.name}
              {item.version.valid_from ? `, ${dateLabel(item.version.valid_from)}` : ""}
            </option>
          ))}
        </Select>
      )}
      {template.cycle_weeks.length > 1 && (
        <ChoiceGroup
          variant="filter"
          stretch={false}
          label={t("permanent.weeks")}
          value={week}
          onChange={setWeek}
          options={[
            { value: "", label: t("permanent.allWeeks") },
            ...template.cycle_weeks.map((item) => ({ value: item.id, label: item.code })),
          ]}
        />
      )}
    </>
  );
}
