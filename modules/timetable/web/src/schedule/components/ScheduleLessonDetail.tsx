import type { LessonDetailProps } from "./LessonDetailContext";

import {
  Badge,
  DetailList,
  DetailPopover,
  dateLabel,
  schoolDay,
  timeLabel,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { ArrowRight, ChevronRight } from "lucide-react";

import { lessonChanges } from "../entities";
import { useClassbookLessonDetail } from "./LessonDetailContext";
import { ScheduleLessonSummary } from "./ScheduleLessonSummary";

export function LessonPreview({
  className,
  label,
  ...props
}: LessonDetailProps & { className: string; label: string }) {
  return (
    <DetailPopover
      title={props.lesson.subject_name}
      trigger={(trigger) => (
        <button type="button" {...trigger} className={className} aria-label={label}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
    >
      <ScheduleLessonDetail {...props} />
    </DetailPopover>
  );
}

// pro podrobnosti hodiny, v seznamu pouzij ScheduleLessonSummary.
export function ScheduleLessonDetail(props: LessonDetailProps) {
  const Detail = useClassbookLessonDetail();
  if (Detail) return <Detail {...props} />;
  return <LessonSummaryWithChanges {...props} />;
}

function LessonSummaryWithChanges({ lesson, schedule, targets }: LessonDetailProps) {
  const { t } = useTranslation("timetable");
  return (
    <>
      <ScheduleLessonSummary lesson={lesson} targets={targets} />
      {lesson.change_type === "modified" && (
        <ScheduleLessonChanges lesson={lesson} schedule={schedule} />
      )}
      {lesson.unresolved_reasons.length > 0 && <p>{t("copy.substitutionRequired")}</p>}
    </>
  );
}

function interval(start: string, end: string, short: boolean) {
  if (short && schoolDay(start) === schoolDay(end)) return `${timeLabel(start)}–${timeLabel(end)}`;
  const finish = schoolDay(start) === schoolDay(end) ? timeLabel(end) : dateLabel(end, true);
  return `${dateLabel(start, true)}–${finish}`;
}

type ChangeProps = Pick<LessonDetailProps, "lesson" | "schedule">;

// Den a detail sdileji i pravidla pro skryte puvodni udaje.
function useLessonChanges({ lesson, schedule }: ChangeProps, agenda = false) {
  const { t } = useTranslation("timetable");
  if (lesson.change_type === "cancelled") return [];
  const change = lessonChanges(lesson);
  const short = agenda && schoolDay(lesson.original_starts_at) === schoolDay(lesson.starts_at);
  const items = [];
  if (change.time)
    items.push({
      key: "time",
      badge: t("board.timeChange"),
      kind: "time" as const,
      unknown: undefined,
      label: t("detail.time"),
      before: interval(lesson.original_starts_at, lesson.original_ends_at, short),
      after: interval(lesson.starts_at, lesson.ends_at, short),
    });
  if (change.teacher) {
    // pri vyslovnem null neodvozujeme skryte jmeno z jine hodiny
    const before =
      "original_teacher_name" in lesson
        ? lesson.original_teacher_name
        : schedule.find(
            (item) => item.teacher_id === lesson.original_teacher_id && item.teacher_name,
          )?.teacher_name;
    items.push({
      key: "teacher",
      badge: t("board.teacherChange"),
      kind: "person" as const,
      label: t("detail.teacher"),
      before: typeof before === "string" ? before : undefined,
      unknown: t("detail.teacherChanged"),
      after: lesson.teacher_name,
    });
  }
  if (change.room) {
    const previous =
      "original_room_name" in lesson
        ? undefined
        : schedule.find(
            (item) =>
              item.room_id === lesson.original_room_id && (item.room_code || item.room_name),
          );
    const before =
      "original_room_name" in lesson
        ? lesson.original_room_name
        : previous?.room_code || previous?.room_name;
    items.push({
      key: "room",
      badge: t("board.roomChange"),
      kind: "room" as const,
      label: t("detail.room"),
      before: lesson.original_room_id
        ? typeof before === "string"
          ? before
          : undefined
        : t("detail.noRoom"),
      unknown: t("detail.roomChanged"),
      after: lesson.room_code || lesson.room_name || t("detail.noRoom"),
    });
  }
  return items;
}

export function AgendaChanges(props: ChangeProps) {
  const { t } = useTranslation("timetable");
  const items = useLessonChanges(props, true);
  if (props.lesson.change_type === "cancelled")
    return (
      <Badge kind="status" tone="warning">
        {t("detail.cancelled")}
      </Badge>
    );
  if (!items.length)
    return (
      <Badge kind="status" tone="info">
        {t("detail.modified")}
      </Badge>
    );
  return items.map(({ key, badge, before, after }) => (
    <span key={key} className="timetable-agenda-change">
      <Badge kind="status" tone="info">
        {badge}
      </Badge>
      <span className="timetable-agenda-values">
        {before && (
          <span className="timetable-agenda-before">
            <span className="sr-only">{t("detail.previous", { value: before })}</span>
            <span aria-hidden="true">{before}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </span>
        )}
        <span className="sr-only">{t("detail.now", { value: after })}</span>
        <span aria-hidden="true">{after}</span>
      </span>
    </span>
  ));
}

export function ScheduleLessonChanges(props: ChangeProps) {
  const { t } = useTranslation("timetable");
  const items = useLessonChanges(props);
  if (!items.length) return null;
  return (
    <DetailList
      items={items.map(({ key, kind, label, before, after, unknown }) => ({
        key,
        kind,
        fullWidth: true,
        label,
        value: (
          <ValueGroup>
            <ValueText>{before ? t("detail.previous", { value: before }) : unknown}</ValueText>
            <ValueText tone="info">{t("detail.now", { value: after })}</ValueText>
          </ValueGroup>
        ),
      }))}
    />
  );
}
