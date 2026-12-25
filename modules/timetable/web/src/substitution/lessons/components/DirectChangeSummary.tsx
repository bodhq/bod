import type { AgendaImpact, LessonChangesCreate, ScheduleLesson } from "@bod/api-client";

import {
  DateText,
  RecordRow,
  timeLabel,
  useRecordCatalog,
  useTranslation,
  ValueText,
} from "@bod/core";

import { periodTime } from "../../../grid/periods";
import { usePlanningData } from "../../../workspace/hooks/usePlanningData";
import { LessonImpacts } from "./LessonImpacts";

export function DirectChangeSummary({
  changes,
  lessons,
  names,
  impacts,
}: {
  changes: LessonChangesCreate[];
  lessons: ScheduleLesson[];
  names: Record<string, Record<string, string>>;
  impacts: AgendaImpact[];
}) {
  const { t } = useTranslation("timetable"),
    { getResource } = useRecordCatalog(),
    planning = usePlanningData({
      collections: ["rooms", "subjects", "teaching_groups", "time_slots"],
    });
  const recordName = (collection: string, id: unknown) => {
    const known = names[collection]?.[String(id)];
    if (known) return known;
    const row = planning.rows(collection).find((item) => item.id === id);
    if (!row) return undefined;
    const label =
      row.display_name ??
      row.code ??
      row.name ??
      [row.first_name, row.last_name].filter(Boolean).join(" ");
    return label ? String(label) : undefined;
  };
  return (
    <ul className="ui-plain-list">
      {changes.map((change) => {
        const lesson = lessons.find(
          (row) => row.lesson_occurrence_id === change.lesson_occurrence_id,
        );
        const subject = String(
          lesson?.subject_name ??
            recordName("subjects", lesson?.subject_id) ??
            t("substitute.lesson"),
        );
        const group = lesson?.group_name ?? recordName("teaching_groups", lesson?.group_id);
        const fields = getResource("lesson_changes").fields.filter(
          (field) =>
            field.name !== "lesson_occurrence_id" &&
            field.name !== "change_type" &&
            field.name !== "room_changed" &&
            (change[field.name as keyof LessonChangesCreate] != null ||
              (field.name === "replacement_room_id" && change.room_changed)),
        );
        return (
          <RecordRow
            key={change.lesson_occurrence_id}
            title={group ? t("analysis.source", { subject, group }) : subject}
            metadata={
              <ValueText emphasis tone={change.change_type === "cancelled" ? "warning" : "info"}>
                {t(
                  change.change_type === "cancelled"
                    ? "substitute.proposedCancellation"
                    : "substitute.proposedChange",
                )}
              </ValueText>
            }
          >
            {lesson && (
              <>
                <p>
                  <DateText value={lesson.starts_at} />
                  {", "}
                  {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
                </p>
                <p>
                  {[lesson.teacher_name, lesson.room_code ?? lesson.room_name]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </>
            )}
            <LessonImpacts
              impacts={impacts.filter((item) => item.occurrence_id === change.lesson_occurrence_id)}
            />
            {fields.length > 0 && (
              <ul>
                {fields.map((field) => {
                  const value = change[field.name as keyof LessonChangesCreate];
                  const target = planning
                    .rows(
                      field.name === "replacement_teacher_id"
                        ? "users"
                        : field.name === "replacement_time_slot_id"
                          ? "time_slots"
                          : "rooms",
                    )
                    .find((row) => row.id === value);
                  return (
                    <li key={field.name}>
                      {field.label}
                      {": "}
                      {field.name === "replacement_date" && typeof value === "string" ? (
                        <DateText value={value} />
                      ) : field.name === "replacement_room_id" && value == null ? (
                        t("daily.roomRemoved")
                      ) : target && field.name === "replacement_time_slot_id" ? (
                        t("daily.slotTime", periodTime(target))
                      ) : field.name.endsWith("_id") ? (
                        (recordName(
                          field.name === "replacement_teacher_id"
                            ? "users"
                            : field.name === "replacement_time_slot_id"
                              ? "time_slots"
                              : "rooms",
                          value,
                        ) ?? t("daily.unavailableName"))
                      ) : typeof value === "boolean" ? (
                        t(value ? "review.ready" : "review.notReady")
                      ) : (
                        String(value)
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </RecordRow>
        );
      })}
    </ul>
  );
}
