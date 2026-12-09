import type { LessonChangesCreate, ScheduleLesson } from "@bod/api-client/types.gen";

import {
  addDays,
  isSchoolDate,
  schoolDay,
  timeLabel,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { getScheduleBellSchedule, materializeLesson } from "../../schedule/api";
import { usePlanningCommand } from "../../workspace/usePlanningCommand";
import { requestApi } from "./api";

export function useTeacherRequestForm(lesson: ScheduleLesson, onSaved: () => void) {
  const { t } = useTranslation("timetable");
  const command = usePlanningCommand(),
    refresh = useWorkspaceRefresh();
  const [kind, setKind] = useState("move");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(schoolDay(lesson.starts_at));
  const [slotId, setSlotId] = useState("");
  const prepared = useRef<{ key: string; revision: string; change: LessonChangesCreate } | null>(
    null,
  );
  const bells = useQuery({
    queryKey: [...workspaceKey, "own-lesson-slots", lesson.scheduled_date],
    queryFn: ({ signal }) =>
      getScheduleBellSchedule(lesson.scheduled_date, addDays(lesson.scheduled_date, 1), signal),
  });
  const slots =
    bells.data?.find((row) => row.timetable_version_id === lesson.timetable_version_id)
      ?.time_slots ?? [];
  const originalSlot = slots.find(
    (slot) =>
      slot.start_time.slice(0, 5) === timeLabel(lesson.starts_at) &&
      slot.end_time.slice(0, 5) === timeLabel(lesson.ends_at),
  );
  const slot = slotId || originalSlot?.id || "";
  const changedTime = date !== schoolDay(lesson.starts_at) || (!!slot && slot !== originalSlot?.id);
  const valid =
    !!reason.trim() && (kind === "cancel" || (isSchoolDate(date) && !!slot && changedTime));
  const save = useMutation({
    mutationFn: async () => {
      if (!valid) throw new Error(t("requests.invalid"));
      const key = JSON.stringify([kind, reason.trim(), date, slot]);
      if (prepared.current?.key !== key) {
        const occurrenceId =
          lesson.lesson_occurrence_id ??
          (await materializeLesson(lesson.timetable_entry_id, lesson.scheduled_date)).id;
        const context = await requestApi.ownTeaching(
          lesson.scheduled_date,
          addDays(lesson.scheduled_date, 1),
          0,
        );
        const current = context.lessons.find((row) => row.lesson_occurrence_id === occurrenceId);
        if (
          !current ||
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
    onSuccess: async () => {
      await refresh();
      onSaved();
    },
  });
  return {
    kind,
    setKind,
    reason,
    setReason,
    date,
    setDate,
    slot,
    setSlotId,
    slots,
    bells,
    valid,
    save,
    dirty: !!reason || kind !== "move" || changedTime,
  };
}
