import type { LessonChangesCreate, ScheduleLesson } from "@bod/api-client/types.gen";

import {
  addDays,
  isSchoolDate,
  localInstant,
  schoolDay,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { materializeLesson } from "../../../schedule/api";
import { scheduleQueries } from "../../../schedule/queries";
import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { findOwnLesson, requestApi } from "../api";

export function useTeacherRequestForm(lesson: ScheduleLesson, onSaved: () => void) {
  const { t } = useTranslation("timetable");
  const command = usePlanningCommand(),
    refresh = useWorkspaceRefresh();
  const actualDay = schoolDay(lesson.starts_at);
  // dalsi presun by nahradil i prirazeni suplujiciho a ucebny
  const canMove = lesson.change_type === null;
  const initialKind = canMove ? "move" : "cancel";
  const [kind, setKind] = useState<string>(initialKind);
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(actualDay);
  const [slotId, setSlotId] = useState("");
  const prepared = useRef<{ key: string; revision: string; change: LessonChangesCreate } | null>(
    null,
  );
  const bells = useQuery({
    ...scheduleQueries.bells(lesson.scheduled_date, addDays(lesson.scheduled_date, 1)),
    enabled: canMove && kind === "move",
  });
  const slots =
    bells.data?.find((row) => row.timetable_version_id === lesson.timetable_version_id)
      ?.time_slots ?? [];
  // pri porovnani se zvonenim musi byt hodiny ve stejnem formatu i v anglictine
  const from = localInstant(lesson.starts_at).slice(-5);
  const to = localInstant(lesson.ends_at).slice(-5);
  const originalSlot = slots.find(
    (slot) => slot.start_time.slice(0, 5) === from && slot.end_time.slice(0, 5) === to,
  );
  const slot = slotId || originalSlot?.id || "";
  const changedTime = date !== actualDay || (!!slot && slot !== originalSlot?.id);
  const valid =
    !!reason.trim() &&
    (kind === "cancel" ||
      (kind === "move" &&
        canMove &&
        bells.isSuccess &&
        isSchoolDate(date) &&
        slots.some((item) => item.id === slot) &&
        changedTime));
  const save = useMutation({
    mutationFn: async () => {
      if (!valid) throw new Error(t("requests.invalid"));
      const key = JSON.stringify(
        kind === "cancel" ? [kind, reason.trim()] : [kind, reason.trim(), date, slot],
      );
      if (prepared.current?.key !== key) {
        const occurrenceId =
          lesson.lesson_occurrence_id ??
          (await materializeLesson(lesson.timetable_entry_id, lesson.scheduled_date)).id;
        const context = await findOwnLesson(actualDay, addDays(actualDay, 1), occurrenceId);
        if (!context) throw new Error(t("commands.changed"));
        const current = context.lesson;
        if (
          current.is_retired ||
          current.assignment_status !== "current" ||
          current.timetable_entry_id !== lesson.timetable_entry_id ||
          current.timetable_version_id !== lesson.timetable_version_id ||
          current.scheduled_date !== lesson.scheduled_date ||
          current.subject_id !== lesson.subject_id ||
          current.group_id !== lesson.group_id ||
          Date.parse(current.starts_at) !== Date.parse(lesson.starts_at) ||
          Date.parse(current.ends_at) !== Date.parse(lesson.ends_at) ||
          current.teacher_id !== lesson.teacher_id ||
          current.room_id !== lesson.room_id ||
          current.change_type !== lesson.change_type
        )
          throw new Error(t("commands.changed"));
        const change: LessonChangesCreate =
          kind === "cancel"
            ? { lesson_occurrence_id: occurrenceId, change_type: "cancelled", room_changed: false }
            : {
                lesson_occurrence_id: occurrenceId,
                change_type: "modified",
                replacement_date: date,
                replacement_time_slot_id: slot,
                room_changed: false,
              };
        prepared.current = { key, revision: context.revision, change };
      }
      const draft = prepared.current;
      return command(
        `own-proposal:${lesson.timetable_entry_id}:${lesson.scheduled_date}`,
        draft.revision,
        { reason: reason.trim(), changes: [draft.change] },
        (body) => requestApi.propose({ body }),
      );
    },
    onError: (error) => {
      // pri ztrate odpovedi musi dalsi pokus pouzit totozny prikaz
      if (error instanceof Error && "reason" in error && error.reason === "stale_revision")
        prepared.current = null;
    },
    onSuccess: async () => {
      await refresh();
      onSaved();
    },
  });
  return {
    canMove,
    kind,
    setKind,
    reason,
    setReason,
    date,
    setDate,
    slot,
    changedTime,
    setSlotId,
    slots,
    bells,
    valid,
    save,
    dirty: !!reason || kind !== initialKind || (kind === "move" && changedTime),
  };
}
