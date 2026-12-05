import type { ExcuseDetail } from "@bod/api-client/types.gen";

import { valueLabels } from "@/core/records/format";
import { DateBadge } from "@/core/time/DateBadge";
import { dateLabel, timeLabel as time } from "@/core/time/school";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { Checkbox } from "@/core/ui/forms/Checkbox";

import { ExcuseDecisionStatus } from "./ExcuseStatus";

export function ExcuseHourList({
  items,
  status,
  selected = [],
  onSelectionChange,
  disabled = false,
}: {
  items: ExcuseDetail["items"];
  status: ExcuseDetail["status"];
  selected?: string[];
  onSelectionChange?: (ids: string[]) => void;
  disabled?: boolean;
}) {
  return (
    <ul className="excuse-hour-list" data-selection-enabled={!!onSelectionChange || undefined}>
      {items.map((detail) => (
        <li key={detail.item.attendance_record_id} className="excuse-hour-row">
          <div className="excuse-hour-selection">
            {onSelectionChange && detail.can_decide && (
              <Checkbox
                label={
                  <span className="sr-only">
                    Vybrat {detail.subject_name}, {dateLabel(detail.starts_at, true)}
                  </span>
                }
                checked={selected.includes(detail.item.attendance_record_id)}
                disabled={disabled}
                onChange={(event) =>
                  onSelectionChange(
                    event.target.checked
                      ? [...selected, detail.item.attendance_record_id]
                      : selected.filter((item) => item !== detail.item.attendance_record_id),
                  )
                }
              />
            )}
            <div className="excuse-hour-content">
              <h4 className="font-semibold">{detail.subject_name}</h4>
              <BadgeGroup>
                <DateBadge value={detail.starts_at} label="Datum výuky" />
                <Badge kind="time">
                  {time(detail.starts_at)}–{time(detail.ends_at)}
                </Badge>
                <ExcuseDecisionStatus decision={detail.item.decision} status={status} />
                <Badge>{valueLabels[detail.attendance.status]}</Badge>
                {detail.attendance.late_minutes != null && (
                  <Badge kind="time">Zpoždění {detail.attendance.late_minutes} min</Badge>
                )}
                {detail.attendance.missed_minutes != null && (
                  <Badge kind="time">Absence {detail.attendance.missed_minutes} min</Badge>
                )}
                {detail.attendance.is_excused && detail.item.decision !== "approved" && (
                  <Badge tone="success">Absence je omluvená</Badge>
                )}
                {detail.item.decided_at && (
                  <Badge kind="date">Rozhodnuto {dateLabel(detail.item.decided_at, true)}</Badge>
                )}
              </BadgeGroup>
              {detail.item.decision_note && (
                <div className="excuse-decision-note">
                  <p className="ui-eyebrow">Vyjádření školy</p>
                  <p className="whitespace-pre-wrap wrap-anywhere">{detail.item.decision_note}</p>
                </div>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
