import {
  NavigationLink,
  Panel,
  ResourceManager,
  recordQueries,
  today,
  useRecordCatalog,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { YearRollover } from "../rollover/views/YearRollover";

export function SchoolYearsView() {
  const { getResource } = useRecordCatalog();
  const { t } = useTranslation("school");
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
      {years.isSuccess &&
        (!years.data.length ? (
          <Panel>
            <p>{t("rollover.firstYear")}</p>
          </Panel>
        ) : (
          <>
            <YearRollover
              ready={years.data.some((source) =>
                years.data.some(
                  (target) =>
                    target.id !== source.id && String(target.starts_on) >= String(source.ends_on),
                ),
              )}
            />
            {years.data.length === 1 && years.data[0] && (
              <NavigationLink
                href={`/app/school?evidence=classes&schoolYear=${encodeURIComponent(String(years.data[0].id))}`}
              >
                {t("rollover.classesFor", { year: String(years.data[0].name) })}
              </NavigationLink>
            )}
          </>
        ))}
      <ResourceManager
        headerVariant={years.data?.length ? "section" : "page"}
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
