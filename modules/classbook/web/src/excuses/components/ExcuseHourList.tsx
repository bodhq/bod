import type { ExcuseDetail } from "@bod/api-client/types.gen";

import {
  Badge,
  DetailList,
  dateLabel,
  useTranslation,
  ValueGroup,
  ValueText,
  valueLabels,
} from "@bod/core";

import { AttendanceDuration, AttendanceHours } from "../../attendance/components/AttendanceHours";
import { lessonLimits } from "../../attendance/lesson-selection";
import { ExcuseDecisionStatus } from "./ExcuseStatus";

// pro jednotlive omlouvane hodiny, souhrn uved pres ExcuseSummary.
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
    <AttendanceHours
      lessonLimit={lessonLimits.review}
      items={items}
      getId={(row) => row.item.attendance_record_id}
      canSelect={(row) => row.can_decide}
      selected={selected}
      onChange={onSelectionChange}
      disabled={disabled}
    >
      {(detail) => (
        <>
          <ValueGroup>
            {(!onSelectionChange || detail.item.decision !== "pending") && (
              <ExcuseDecisionStatus decision={detail.item.decision} status={status} />
            )}
            {(detail.attendance.missed_minutes == null ||
              detail.attendance.status !== "absent") && (
              <Badge kind="status">{valueLabels[detail.attendance.status]}</Badge>
            )}
            <AttendanceDuration
              late={detail.attendance.late_minutes}
              missed={detail.attendance.missed_minutes}
            />
            {detail.attendance.is_excused && detail.item.decision !== "approved" && (
              <Badge kind="status" tone="success">
                {t("excuses.attendanceExcused")}
              </Badge>
            )}
          </ValueGroup>
          <DetailList
            layout="summary"
            items={[
              ...(detail.item.decided_at
                ? [
                    {
                      key: "decided",
                      label: t("excuses.decided"),
                      value: (
                        <ValueText>
                          <time dateTime={detail.item.decided_at}>
                            {dateLabel(detail.item.decided_at, true)}
                          </time>
                        </ValueText>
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
        </>
      )}
    </AttendanceHours>
  );
}
