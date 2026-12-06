import { ChoiceGroup, EmptyState, ErrorState, LoadingState, Panel, PanelHeader } from "@bod/core";

import { useAttendanceOverview } from "../hooks/useAttendanceOverview";
import { AttendanceOverview } from "./AttendanceOverview";
import { AttendancePeriodFields } from "./AttendancePeriodFields";

export function OwnAttendanceOverview() {
  const attendance = useAttendanceOverview();
  const { student, rangeError, query, records, grouping, setGrouping, groups } = attendance;
  return (
    <section className="ui-stack">
      <Panel as="div" className="personal-attendance-filters">
        <PanelHeader
          title="Přehled absence"
          description="Celková absence za zvolené období podle předmětů nebo dnů."
        />
        <div className="classbook-filter-bar">
          <AttendancePeriodFields attendance={attendance} />
          <ChoiceGroup
            label="Zobrazení přehledu"
            value={grouping}
            onChange={setGrouping}
            options={[
              { value: "subjects", label: "Podle předmětů" },
              { value: "days", label: "Podle dnů" },
            ]}
          />
        </div>
        <details className="classbook-help">
          <summary>Jak se počítá absence?</summary>
          <p className="attendance-hint">
            Procenta vycházejí ze všech hodin se zapsanou docházkou v období, včetně přítomnosti.
            Absence je podíl zameškaných minut z celkového času výuky. Zahrnuje omluvené hodiny,
            zpoždění i dřívější odchody.
          </p>
        </details>
      </Panel>
      {rangeError || !student ? null : query.isLoading ? (
        <LoadingState>Načítám přehled absence…</LoadingState>
      ) : query.isError ? (
        <ErrorState
          title="Přehled absence se nepodařilo načíst"
          error={query.error}
          onRetry={() => query.refetch()}
        />
      ) : !records.length ? (
        <EmptyState
          title="V tomto období není zapsaná docházka"
          description="Zobrazují se pouze hodiny s podepsaným zápisem. Můžete zvolit jiné období."
        />
      ) : (
        <AttendanceOverview groups={groups} grouping={grouping} />
      )}
    </section>
  );
}
