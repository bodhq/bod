import {
  AsyncContent,
  ChoiceGroup,
  DisclosureSummary,
  EmptyState,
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
  const { student, rangeError, query, grouping, setGrouping, groups } = attendance;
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
        <details className="classbook-help">
          <DisclosureSummary tabIndex={0}>{t("overview.helpTitle")}</DisclosureSummary>
          <p className="attendance-hint">{t("overview.help")}</p>
        </details>
        {!rangeError && !!student && (
          <AsyncContent state={queryContent(query, () => groups)} onRetry={() => query.refetch()}>
            {(value) =>
              value.status === "ready" && value.data.length === 0 ? (
                <EmptyState
                  title={t("overview.empty")}
                  description={t("overview.emptyDescription")}
                />
              ) : (
                <AttendanceOverview value={value} grouping={grouping} />
              )
            }
          </AsyncContent>
        )}
      </Panel>
    </section>
  );
}
