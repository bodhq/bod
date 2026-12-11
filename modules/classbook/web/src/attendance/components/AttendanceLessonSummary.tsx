import type { ReactNode } from "react";
import type { AttendanceView } from "../attendance";

import {
  Badge,
  BadgeGroup,
  DateBadge,
  i18n as moduleI18n,
  timeLabel as time,
  useTranslation as useModuleTranslation,
  valueLabels,
} from "@bod/core";

export function AttendanceLessonSummary({
  record,
  showStatus = false,
  showGroup = true,
  metadata,
  children,
}: {
  record: AttendanceView;
  showStatus?: boolean;
  showGroup?: boolean;
  metadata?: ReactNode;
  children?: ReactNode;
}) {
  useModuleTranslation("classbook");
  return (
    <div className="excuse-section">
      <p className="font-semibold">{record.subject_name}</p>
      <BadgeGroup>
        {record.starts_at ? (
          <DateBadge value={record.starts_at} label={moduleI18n.t("classbook:copy.teachingDate")} />
        ) : (
          <Badge>{moduleI18n.t("classbook:copy.dateNotSpecified")}</Badge>
        )}
        {record.starts_at && record.ends_at && (
          <Badge kind="time">
            {time(record.starts_at)}
            {"–"}
            {time(record.ends_at)}
          </Badge>
        )}
        {showGroup && <Badge kind="group">{record.group_name}</Badge>}
        {showStatus && <Badge kind="status">{valueLabels[record.status]}</Badge>}
        {metadata}
      </BadgeGroup>
      {children}
    </div>
  );
}
