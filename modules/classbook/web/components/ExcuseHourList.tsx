import type { ExcuseDetail } from "@bod/api-client/types.gen";

import {
  Badge,
  BadgeGroup,
  Checkbox,
  DateBadge,
  DetailList,
  dateLabel,
  timeLabel as time,
  useTranslation,
  valueLabels,
} from "@bod/core";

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
  const { t } = useTranslation("classbook");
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
              <div className="ui-detail-heading">
                <h4 className="font-semibold">{detail.subject_name}</h4>
                <ExcuseDecisionStatus decision={detail.item.decision} status={status} />
              </div>
              <BadgeGroup>
                <DateBadge value={detail.starts_at} label="Datum výuky" variant="plain" />
                <Badge kind="time" variant="plain">
                  {time(detail.starts_at)}–{time(detail.ends_at)}
                </Badge>
              </BadgeGroup>
              <DetailList
                items={[
                  {
                    key: "attendance",
                    label: t("excuses.attendanceLabel"),
                    value: (
                      <BadgeGroup>
                        <Badge variant="plain">{valueLabels[detail.attendance.status]}</Badge>
                        {detail.attendance.late_minutes != null && (
                          <Badge variant="plain" kind="time">
                            {t("excuses.lateMinutes", { count: detail.attendance.late_minutes })}
                          </Badge>
                        )}
                        {detail.attendance.missed_minutes != null && (
                          <Badge variant="plain" kind="time">
                            {t("excuses.missedMinutes", {
                              count: detail.attendance.missed_minutes,
                            })}
                          </Badge>
                        )}
                        {detail.attendance.is_excused && detail.item.decision !== "approved" && (
                          <Badge tone="success">{t("excuses.attendanceExcused")}</Badge>
                        )}
                      </BadgeGroup>
                    ),
                  },
                  ...(detail.item.decided_at
                    ? [
                        {
                          key: "decided",
                          label: t("excuses.decided"),
                          value: (
                            <Badge kind="date" variant="plain">
                              <time dateTime={detail.item.decided_at}>
                                {dateLabel(detail.item.decided_at, true)}
                              </time>
                            </Badge>
                          ),
                        },
                      ]
                    : []),
                  ...(detail.item.decision_note
                    ? [
                        {
                          key: "note",
                          label: t("excuses.schoolNote"),
                          value: detail.item.decision_note,
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
