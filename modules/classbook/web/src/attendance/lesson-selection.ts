import {
  zAttendanceResolutionBatch,
  zDecisionBatch,
  zExcuseRequest,
} from "@bod/api-client/zod.gen";
import { requireValue, schoolDay } from "@bod/core";

export const lessonLimits = {
  request: requireValue(zExcuseRequest.shape.attendance_record_ids.toJSONSchema().maxItems),
  review: requireValue(zDecisionBatch.shape.record_ids.toJSONSchema().maxItems),
  resolution: requireValue(zAttendanceResolutionBatch.shape.records.toJSONSchema().maxItems),
};

export function spansDays(rows: readonly { starts_at: string | null }[]) {
  if (rows.length < 2) return false;
  const start = rows[0]?.starts_at;
  const first = start ? schoolDay(start) : null;
  return rows.some((row) => !row.starts_at || schoolDay(row.starts_at) !== first);
}
