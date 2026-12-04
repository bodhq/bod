import type { ReactNode } from "react";
import type { AttendanceView } from "../attendance";

import { valueLabels } from "@/core/records/format";
import { DateBadge } from "@/core/time/DateBadge";
import { timeLabel as time } from "@/core/time/school";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";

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
  return (
    <div className="excuse-section">
      <p className="font-semibold">{record.subject_name}</p>
      <BadgeGroup>
        {record.starts_at ? (
          <DateBadge value={record.starts_at} label="Datum výuky" />
        ) : (
          <Badge>Termín neuveden</Badge>
        )}
        {record.starts_at && record.ends_at && (
          <Badge kind="time">
            {time(record.starts_at)}–{time(record.ends_at)}
          </Badge>
        )}
        {showGroup && <Badge kind="group">{record.group_name}</Badge>}
        {showStatus && <Badge>{valueLabels[record.status]}</Badge>}
        {metadata}
      </BadgeGroup>
      {children}
    </div>
  );
}
