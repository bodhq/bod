import type { LessonChangesCreate } from "@bod/api-client/types.gen";
import type { useSubstitution } from "../../hooks/useSubstitution";
import type { LessonSelection } from "../model";

import { addDays, recordQueries, useRecordCatalog, useTranslation } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { periodTime } from "../../../grid/periods";
import { scheduleQueries } from "../../../schedule/queries";
import { useTeachingResources } from "../../hooks/useTeachingResources";

export interface ChangeLessonsOptions extends LessonSelection {
  model: ReturnType<typeof useSubstitution>;
  onClose: () => void;
}

export function useChangeLessons({
  lessons,
  model,
  initial,
  original,
  originalNotes,
}: ChangeLessonsOptions) {
  const { t } = useTranslation("timetable");
  const { getResource } = useRecordCatalog();
  const resource = getResource("lesson_changes");
  const first = lessons[0];
  const day = first?.scheduled_date ?? "";
  const sameVersion = lessons.every(
    (item) => item.timetable_version_id === first?.timetable_version_id,
  );
  const [values, setValues] = useState({
    kind: "modified",
    date: "",
    slot: "",
    teacher: "",
    room: "",
    note: "",
    ...initial,
  });
  const change = (field: keyof typeof values) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }));
  const cancel = values.kind === "cancelled";
  const { years, resources: options } = useTeachingResources(day, { refresh: !!initial });
  const bells = useQuery({
    ...scheduleQueries.bells(day, day ? addDays(day, 1) : day),
    enabled: sameVersion && !!day,
    staleTime: initial ? 0 : 60000,
  });
  const slots =
    bells.data?.find((item) => item.timetable_version_id === first?.timetable_version_id)
      ?.time_slots ?? [];
  const modified = lessons.some((lesson) => lesson.change_type);
  const previous = useQuery({
    ...recordQueries.all(resource),
    enabled: modified,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const teachers = options.data?.teachers.filter((row) => row.is_active) ?? [];
  const modifiedIds = new Set(
    lessons.filter((lesson) => lesson.change_type).map((lesson) => lesson.lesson_occurrence_id),
  );
  const existing = new Map(
    (previous.data ?? [])
      .filter((row) => modifiedIds.has(String(row.lesson_occurrence_id)))
      .map((row) => [String(row.lesson_occurrence_id), row]),
  );
  const notes = Object.fromEntries(
    Array.from(existing, ([id, row]) => [id, String(row.note ?? "")]),
  );
  const [confirmedValues, confirm] = useState<typeof values>();
  const confirmed = confirmedValues === values;
  const conflicts = lessons.map((lesson, index) => {
    const before = original?.[index];
    if (!before) return false;
    const id = lesson.lesson_occurrence_id ?? "";
    const changedNote = (notes[id] ?? "") !== (originalNotes?.[id] ?? "");
    const changedTime = before.starts_at !== lesson.starts_at || before.ends_at !== lesson.ends_at;
    return !!(
      (before.teacher_id !== lesson.teacher_id &&
        (cancel || (values.teacher && values.teacher !== lesson.teacher_id))) ||
      (before.room_id !== lesson.room_id &&
        (cancel || (values.room && values.room !== (lesson.room_id ?? "none")))) ||
      ((cancel || values.date || values.slot) && changedTime) ||
      (changedNote && values.note.trim() && values.note.trim() !== notes[id])
    );
  });
  const needsConfirmation = conflicts.some(Boolean);
  const rooms = options.data?.rooms.filter((row) => row.is_active) ?? [];
  const loading = years.isFetching || options.isFetching || (sameVersion && bells.isFetching);
  const missingTeacher = values.teacher && !teachers.some((row) => row.id === values.teacher);
  const missingRoom =
    values.room && values.room !== "none" && !rooms.some((row) => row.id === values.room);
  const missingSlot = values.slot && (!sameVersion || !slots.some((row) => row.id === values.slot));
  const failed = years.isError || options.isError || (sameVersion && bells.isError);
  const unavailable =
    !cancel && !loading && !failed && !!(missingTeacher || missingRoom || missingSlot);
  const clearUnavailable = () =>
    setValues((current) => ({
      ...current,
      teacher: missingTeacher ? "" : current.teacher,
      room: missingRoom ? "" : current.room,
      slot: missingSlot ? "" : current.slot,
    }));
  const valid =
    cancel ||
    (!unavailable &&
      !loading &&
      !failed &&
      !!(values.date || values.slot || values.room || values.teacher));
  const submit = async () => {
    const ids = await model.materialize(lessons);
    const changes = ids.map((id, i) => {
      // starsi API uklada celou zmenu, proto zachovavame i nezadane hodnoty
      const old = existing.get(id);
      if (lessons[i]?.change_type && !old) throw new Error(t("commands.changed"));
      return resource.parseCreate({
        lesson_occurrence_id: id,
        note: values.note.trim() || old?.note || null,
        ...(cancel
          ? { change_type: "cancelled", room_changed: false }
          : {
              change_type: "modified",
              replacement_date: values.date || old?.replacement_date || null,
              replacement_time_slot_id: values.slot || old?.replacement_time_slot_id || null,
              replacement_teacher_id: values.teacher || old?.replacement_teacher_id || null,
              room_changed: !!values.room || !!old?.room_changed,
              replacement_room_id:
                values.room === "none" ? null : values.room || old?.replacement_room_id || null,
            }),
      }) as LessonChangesCreate;
    });
    const names = {
      users: Object.fromEntries(teachers.map((row) => [row.id, row.name])),
      rooms: Object.fromEntries(rooms.map((row) => [row.id, row.code])),
      time_slots: Object.fromEntries(
        slots.map((slot) => [slot.id, t("daily.slotTime", periodTime(slot))]),
      ),
    };
    const target = slots.find((slot) => slot.id === values.slot);
    model.setDraft({
      targetPeriod: target && { id: target.id, ...periodTime(target) },
      changes,
      names,
      original: lessons.map((lesson, i) => ({
        ...lesson,
        lesson_occurrence_id: ids[i] ?? lesson.lesson_occurrence_id,
      })),
      originalNotes: notes,
      values,
    });
  };
  return {
    first,
    sameVersion,
    values,
    change,
    cancel,
    years,
    options,
    bells,
    slots,
    modified,
    previous,
    teachers,
    rooms,
    valid: valid && (!needsConfirmation || confirmed),
    notes,
    conflicts,
    needsConfirmation,
    confirmed,
    setConfirmed: (checked: boolean) => confirm(checked ? values : undefined),
    unavailable,
    clearUnavailable,
    loading,
    submit,
  };
}
