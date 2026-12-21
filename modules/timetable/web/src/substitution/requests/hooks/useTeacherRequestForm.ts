import type { LessonChangesCreate, ScheduleLesson } from "@bod/api-client/types.gen";

import {
  addDays,
  isSchoolDate,
  isUncertainCommandError,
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
  const [uncertain, setUncertain] = useState(false);
  const [outdated, setOutdated] = useState(false);
  const prepared = useRef<{
    key: string;
    revision: string;
    change: LessonChangesCreate;
    reason: string;
  } | null>(null);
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
    !outdated &&
    !!reason.trim() &&
    (kind === "cancel" ||
      (kind === "move" &&
        canMove &&
        bells.isSuccess &&
        isSchoolDate(date) &&
        slots.some((item) => item.id === slot) &&
        changedTime));
  const changedLesson = () => {
    setOutdated(true);
    void refresh();
    return new Error(t("requests.lessonChanged"));
  };
  const save = useMutation({
    retry: false,
    networkMode: "always",
    gcTime: 0,
    mutationFn: async () => {
      if (!valid && !uncertain) throw new Error(t("requests.invalid"));
      const key = JSON.stringify(
        kind === "cancel" ? [kind, reason.trim()] : [kind, reason.trim(), date, slot],
      );
      if (!uncertain && prepared.current?.key !== key) {
        const occurrenceId =
          lesson.lesson_occurrence_id ??
          (await materializeLesson(lesson.timetable_entry_id, lesson.scheduled_date)).id;
        const context = await findOwnLesson(actualDay, addDays(actualDay, 1), occurrenceId);
        if (!context) throw changedLesson();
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
          throw changedLesson();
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
        prepared.current = { key, revision: context.revision, change, reason: reason.trim() };
      }
      const draft = prepared.current;
      if (!draft) throw new Error(t("requests.invalid"));
      return command(
        `own-proposal:${lesson.timetable_entry_id}:${lesson.scheduled_date}`,
        draft.revision,
        { reason: draft.reason, changes: [draft.change] },
        async (body) => {
          try {
            return await requestApi.propose({ body });
          } catch (error) {
            setUncertain(isUncertainCommandError(error));
            throw error;
          }
        },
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
    uncertain,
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
    valid: uncertain || valid,
    save,
    dirty: !!reason || kind !== initialKind || (kind === "move" && changedTime),
  };
}
