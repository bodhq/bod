import type { LessonDetailProps } from "./LessonDetailContext";

import { DateText, useTranslation } from "@bod/core";
import { ChevronRight } from "lucide-react";

import { LessonPopover } from "../../grid/components/LessonPopover";
import { lessonChanges } from "../entities";
import { useClassbookLessonDetail } from "./LessonDetailContext";
import { ScheduleLessonSummary } from "./ScheduleLessonSummary";

export function LessonPreview({
  className,
  label,
  ...props
}: LessonDetailProps & { className: string; label: string }) {
  return (
    <LessonPopover
      title={props.lesson.subject_name}
      trigger={(trigger) => (
        <button type="button" {...trigger} className={className} aria-label={label}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
    >
      <ScheduleLessonDetail {...props} />
    </LessonPopover>
  );
}

export function ScheduleLessonDetail(props: LessonDetailProps) {
  const Detail = useClassbookLessonDetail();
  if (Detail) return <Detail {...props} />;
  return <LessonSummaryWithChanges {...props} />;
}

function LessonSummaryWithChanges({ lesson, schedule, targets }: LessonDetailProps) {
  const { t } = useTranslation("timetable");
  const change = lessonChanges(lesson);
  const beforeTeacher = schedule.find((item) => item.teacher_id === lesson.original_teacher_id);
  const beforeRoom = lesson.original_room_id
    ? schedule.find((item) => item.room_id === lesson.original_room_id)
    : null;
  return (
    <>
      <ScheduleLessonSummary lesson={lesson} targets={targets} />
      {lesson.change_type === "modified" && (change.teacher || change.room || change.time) && (
        <div className="ui-stack gap-1">
          <h3 className="font-semibold">{t("board.before")}</h3>
          {change.teacher && (
            <p>
              {beforeTeacher
                ? t("copy.teacher", { value0: beforeTeacher.teacher_name })
                : t("board.teacherChange")}
            </p>
          )}
          {change.room && (
            <p>
              {lesson.original_room_id
                ? beforeRoom
                  ? t("copy.room2", {
                      value0: beforeRoom.room_code ?? beforeRoom.room_name ?? t("copy.room"),
                    })
                  : t("board.roomChange")
                : t("board.noRoom")}
            </p>
          )}
          {change.time && (
            <p>
              <DateText value={lesson.original_starts_at} includeTime />
              {" – "}
              <DateText value={lesson.original_ends_at} includeTime />
            </p>
          )}
        </div>
      )}
      {lesson.unresolved_reasons.length > 0 && <p>{t("copy.substitutionRequired")}</p>}
    </>
  );
}
