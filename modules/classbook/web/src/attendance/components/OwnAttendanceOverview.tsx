import {
  AsyncContent,
  ChoiceGroup,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  useTranslation,
} from "@bod/core";

import { useAttendanceOverview } from "../hooks/useAttendanceOverview";
import { AttendanceOverview } from "./AttendanceOverview";
import { AttendancePeriodFields } from "./AttendancePeriodFields";

export function OwnAttendanceOverview() {
  const { t } = useTranslation("classbook");
  const attendance = useAttendanceOverview();
  const { student, rangeError, query, grouping, setGrouping } = attendance;
  return (
    <section className="ui-stack">
      <Panel as="div" className="personal-attendance-filters">
        <PanelHeader title={t("overview.title")} description={t("overview.description")} />
        <div className="classbook-filter-bar">
          <AttendancePeriodFields attendance={attendance} />
          <ChoiceGroup
            label={t("overview.grouping")}
            value={grouping}
            onChange={setGrouping}
            options={[
              { value: "subjects", label: t("overview.bySubjects") },
              { value: "days", label: t("overview.byDays") },
            ]}
          />
        </div>
        {!rangeError && !!student && (
          <AsyncContent state={queryContent(query)} onRetry={() => query.refetch()}>
            {(value) => (
              <AttendanceOverview
                summary={value.status === "ready" ? value.data : undefined}
                grouping={grouping}
              />
            )}
          </AsyncContent>
        )}
        {!rangeError && !!student && (
          <Pagination
            offset={attendance.offset}
            pageSize={20}
            count={query.data?.groups.length ?? 0}
            pending={query.isFetching}
            onChange={attendance.setOffset}
          />
        )}
      </Panel>
    </section>
  );
}
