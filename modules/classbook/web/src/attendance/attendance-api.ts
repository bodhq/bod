import type { ExcuseDetail } from "@bod/api-client/types.gen";
import type { AttendanceView } from "./attendance";

import { i18n as moduleI18n } from "@bod/core";

import { getExcuseDetail, getMyExcuses } from "../excuses/api";
import { getMyLessons } from "../journal/api";
import { getMyAttendance } from "./api";

// dochazka pouziva nazvy a casy skutecne zapsane vyuky
export async function getAttendanceView(
  student: string,
  period: { from: string; to: string },
  options: { requests: boolean },
  signal?: AbortSignal,
): Promise<AttendanceView[]> {
  const [records, lessons, requests] = await Promise.all([
    getMyAttendance(student, signal, period),
    getMyLessons(signal, period),
    options.requests ? getMyExcuses(signal, "open") : [],
  ]);
  const entries = new Map(lessons.map((lesson) => [lesson.id, lesson]));
  const pending = new Map<string, string>();
  const open = requests.filter(
    (request) => request.student_id === student && request.status === "open",
  );
  // zadosti respektuji opravneny rozsah, dalsi stav poskytuje projekce dochazky
  for (let offset = 0; offset < open.length; offset += 4) {
    signal?.throwIfAborted();
    const details: ExcuseDetail[] = await Promise.all(
      open.slice(offset, offset + 4).map((request) => getExcuseDetail(request.id, signal)),
    );
    for (const detail of details)
      for (const item of detail.items) {
        if (detail.status === "open" && item.item.decision === "pending")
          pending.set(item.attendance.id, detail.id);
      }
  }
  return records
    .filter(
      (record) =>
        record.student_id === student &&
        entries.get(record.classbook_entry_id)?.status === "signed",
    )
    .map((record) => {
      const lesson = entries.get(record.classbook_entry_id);
      const state =
        record.status === "present"
          ? "not_required"
          : record.is_excused
            ? "excused"
            : record.decision_required || pending.has(record.id)
              ? "pending"
              : record.unexcused_at
                ? "unexcused"
                : "unresolved";
      return {
        ...record,
        subject_id: lesson?.subject_id ?? null,
        starts_at: lesson?.starts_at ?? null,
        ends_at: lesson?.ends_at ?? null,
        subject_name: lesson?.subject_name ?? moduleI18n.t("classbook:copy.subjectNotSpecified"),
        group_name: lesson?.group_name ?? moduleI18n.t("classbook:copy.groupNotProvided"),
        absence_minutes:
          record.status === "present"
            ? 0
            : record.status === "late"
              ? record.late_minutes
              : record.missed_minutes,
        excuse_state: state,
        pending_request_id: pending.get(record.id),
        can_request_excuse: options.requests && ["unresolved", "unexcused"].includes(state),
      };
    });
}
