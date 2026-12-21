import type { ReactNode } from "react";
import type { LessonDetailProps } from "./LessonDetailContext";

import {
  Badge,
  BadgeGroup,
  DateText,
  DetailList,
  NavigationButton,
  timeLabel,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { ArrowUpRight, CalendarDays, Clock } from "lucide-react";

export function ScheduleLessonSummary({
  lesson,
  recordedRoom,
  status,
  targets: related = [],
}: Pick<LessonDetailProps, "lesson" | "targets"> & {
  status?: ReactNode;
  recordedRoom?: string;
}) {
  const { t } = useTranslation("timetable");
  const groupLinks = related.filter((item) => item.kind === "group" || item.kind === "class");
  const singleGroup =
    groupLinks.length === 1 && groupLinks[0]?.name === lesson.group_name
      ? groupLinks[0]
      : undefined;
  function link(item: (typeof related)[number]) {
    const label = `${t("board.switch")} – ${item.label}`;
    return (
      <NavigationButton
        key={item.id}
        size="default"
        aria-label={label}
        title={label}
        onClick={(event) => {
          event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
          item.open();
        }}
      >
        {item.name} <ArrowUpRight size={16} aria-hidden="true" />
      </NavigationButton>
    );
  }
  function value(kind: "teacher" | "room", text: string) {
    const target = related.find((item) => item.kind === kind);
    return target ? link(target) : <ValueText>{text}</ValueText>;
  }
  return (
    <div className="ui-stack">
      <ValueGroup>
        <ValueGroup className="panel-description">
          <span className="sr-only">{t("detail.when")}</span>
          <ValueText icon={<CalendarDays />}>
            <DateText value={lesson.starts_at} />
          </ValueText>
          <ValueText icon={<Clock />}>
            {timeLabel(lesson.starts_at)}
            {"–"}
            {timeLabel(lesson.ends_at)}
          </ValueText>
        </ValueGroup>
        {(status || lesson.change_type) && (
          <BadgeGroup>
            {lesson.change_type === "cancelled" && (
              <Badge kind="status" tone="warning">
                {t("detail.cancelled")}
              </Badge>
            )}
            {lesson.change_type === "modified" && (
              <Badge kind="status" tone="info">
                {t("detail.modified")}
              </Badge>
            )}
            {status}
          </BadgeGroup>
        )}
      </ValueGroup>
      <DetailList
        layout="pairs"
        items={[
          {
            key: "group",
            fullWidth: !!recordedRoom,
            label: t("detail.group"),
            value: singleGroup ? (
              link(singleGroup)
            ) : !groupLinks.length ? (
              <ValueText>{lesson.group_name}</ValueText>
            ) : (
              <ValueGroup>
                {!groupLinks.some((item) => item.name === lesson.group_name) && (
                  <ValueText>{lesson.group_name}</ValueText>
                )}
                {groupLinks.map(link)}
              </ValueGroup>
            ),
          },
          {
            key: "room",
            label: t(recordedRoom ? "detail.scheduledRoom" : "detail.room"),
            value: value("room", lesson.room_code ?? lesson.room_name ?? t("detail.noRoom")),
          },
          ...(recordedRoom
            ? [{ key: "recordedRoom", label: t("detail.recordedRoom"), value: recordedRoom }]
            : []),
          {
            key: "teacher",
            fullWidth: true,
            label: t("detail.teacher"),
            value: value("teacher", lesson.teacher_name),
          },
        ]}
      />
    </div>
  );
}
