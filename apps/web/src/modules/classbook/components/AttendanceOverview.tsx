import type { AttendanceGrouping, AttendanceOverviewGroup } from "../attendance-overview";

import { DateBadge } from "@/core/time/DateBadge";
import { BadgeGroup } from "@/core/ui/feedback/Badge";
import { Panel } from "@/core/ui/layout/Panel";

const number = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 1 });

export function AttendanceOverview({
  groups,
  grouping = "subjects",
}: {
  groups: AttendanceOverviewGroup[];
  grouping?: AttendanceGrouping;
}) {
  return (
    <Panel padded={false} className="attendance-overview" aria-label="Přehled absence">
      <table className="ui-table attendance-overview-table">
        <caption className="sr-only">
          Absence podle {grouping === "subjects" ? "předmětů" : "dnů"} za zvolené období
        </caption>
        <thead>
          <tr>
            <th scope="col">{grouping === "subjects" ? "Předmět" : "Den"}</th>
            <th scope="col">Absence</th>
            <th scope="col">Celé absence</th>
            <th scope="col">Zapsané hodiny</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.id}>
              <th scope="row" className="attendance-overview-subject">
                <span className="attendance-overview-name">{group.label}</span>
                {group.date && (
                  <BadgeGroup>
                    <DateBadge value={group.date} label="Den výuky" />
                  </BadgeGroup>
                )}
                <details className="attendance-overview-details">
                  <summary>Podrobnosti</summary>
                  <dl className="attendance-overview-breakdown">
                    <div>
                      <dt>Přítomnost</dt>
                      <dd>{group.summary.present}</dd>
                    </div>
                    <div>
                      <dt>Pozdní příchody</dt>
                      <dd>{group.summary.late}</dd>
                    </div>
                    <div>
                      <dt>Dřívější odchody</dt>
                      <dd>{group.summary.early}</dd>
                    </div>
                    <div>
                      <dt>Omluvené záznamy</dt>
                      <dd>{group.summary.excused}</dd>
                    </div>
                    <div>
                      <dt>Bez potvrzené omluvy</dt>
                      <dd>{group.summary.unresolved + group.summary.pending}</dd>
                    </div>
                  </dl>
                </details>
                {group.summary.unknown > 0 && (
                  <p className="attendance-hint">
                    Chybí úplné údaje pro výpočet procenta ({group.summary.unknown}).
                  </p>
                )}
              </th>
              <td className="attendance-overview-value">
                <span className="attendance-overview-mobile-label">Absence</span>
                <strong>
                  {group.summary.percent == null
                    ? "—"
                    : `${number.format(group.summary.percent)} %`}
                </strong>
                <span className="attendance-hint">
                  {group.summary.unknown
                    ? "Neúplné údaje"
                    : `${number.format(group.summary.missedMinutes)} min`}
                </span>
              </td>
              <td className="attendance-overview-value">
                <span className="attendance-overview-mobile-label">Celé absence</span>
                <strong>{group.summary.absent}</strong>
              </td>
              <td className="attendance-overview-value">
                <span className="attendance-overview-mobile-label">Zapsané hodiny</span>
                <strong>{group.summary.total}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
