import type { LessonChangesCreate, ScheduleLesson } from "@bod/api-client/types.gen";
import type { useSubstitution } from "../../hooks/useSubstitution";

import { addDays, recordQueries, useRecordCatalog, useTranslation } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { scheduleQueries } from "../../../schedule/queries";
import { useTeachingResources } from "../../hooks/useTeachingResources";

export function useChangeLessons({
  lessons,
  model,
  onClose,
}: {
  lessons: ScheduleLesson[];
  model: ReturnType<typeof useSubstitution>;
  onClose: () => void;
}) {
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
  });
  const change = (field: keyof typeof values) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }));
  const cancel = values.kind === "cancelled";
  const { years, resources: options } = useTeachingResources(day);
  const bells = useQuery({
    ...scheduleQueries.bells(day, day ? addDays(day, 1) : day),
    enabled: sameVersion && !!day,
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
  const rooms = options.data?.rooms.filter((row) => row.is_active) ?? [];
  const valid = cancel || !!(values.date || values.slot || values.room || values.teacher);
  const submit = async () => {
    const ids = await model.materialize(lessons);
    const changes = ids.map((id, i) => {
      // api uklada celou zmenu. dalsi presun nesmi vymazat drivejsi suplovani
      const old = lessons[i]?.change_type
        ? previous.data?.find((row) => row.lesson_occurrence_id === id)
        : undefined;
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
      time_slots: Object.fromEntries(slots.map((slot) => [slot.id, slotLabel(slot)])),
    };
    model.setDraft(changes, names);
    onClose();
  };
  const slotLabel = (slot: (typeof slots)[number]) =>
    t("daily.slotTime", {
      position: slot.position,
      from: slot.start_time.slice(0, 5),
      to: slot.end_time.slice(0, 5),
    });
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
    valid,
    submit,
    slotLabel,
  };
}
