import { ResourceManager, recordQueries, today, useRecordCatalog } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { YearRollover } from "../rollover/views/YearRollover";

export function SchoolYearsView() {
  const { getResource } = useRecordCatalog();
  const resource = getResource("school_years");
  const years = useQuery(recordQueries.all(resource));
  const day = today();
  let start = Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) < 9 ? 1 : 0);
  while (years.data?.some((year) => year.starts_on === `${start}-09-01`)) start += 1;
  const defaults: Record<string, string> = {
    name: `${start}/${start + 1}`,
    starts_on: `${start}-09-01`,
    ends_on: `${start + 1}-09-01`,
  };
  return (
    <div className="ui-stack">
      <YearRollover />
      <ResourceManager
        resource={{
          ...resource,
          fields: resource.fields.map((field) => ({
            ...field,
            defaultValue: defaults[field.name],
          })),
        }}
      />
    </div>
  );
}
