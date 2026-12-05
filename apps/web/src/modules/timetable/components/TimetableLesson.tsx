"use client";

import { LockKeyhole } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { Dialog } from "@/core/ui/overlays/Dialog";

import { teacherSurname } from "../names";

export function TimetableLesson({
  title,
  code,
  group,
  room,
  teacher,
  warning,
  cancelled,
  locked,
  selected,
  onSelect,
  actions,
  detail,
}: {
  title: string;
  code?: string;
  group?: string;
  room?: string;
  teacher?: string;
  warning?: string;
  cancelled?: boolean;
  locked?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  actions?: ReactNode;
  detail?: ReactNode;
}) {
  const [detailOpen, setDetailOpen] = useState(false);
  const surname = teacher ? teacherSurname(teacher) : undefined;
  const content = (
    <>
      <span className="sr-only">{onSelect ? "Vybrat hodinu:" : "Detail hodiny:"}</span>
      <BadgeGroup className="timetable-lesson-context">
        {group && (
          <Badge
            variant="plain"
            className="timetable-context-group"
            title={`Třída / skupina: ${group}`}
          >
            <span className="timetable-context-label">{group}</span>
          </Badge>
        )}
        {room && (
          <Badge variant="plain" className="timetable-context-room" title={`Učebna: ${room}`}>
            <span className="timetable-context-label">{room}</span>
          </Badge>
        )}
      </BadgeGroup>
      <span className="timetable-lesson-subject">
        <strong className={code ? "timetable-lesson-code" : undefined}>{code || title}</strong>
        {code && code !== title && <span className="timetable-lesson-name">{title}</span>}
      </span>
      <span className="timetable-lesson-footer">
        {(cancelled || warning || locked) && (
          <BadgeGroup className="timetable-lesson-status">
            {cancelled && <Badge>Zrušená výuka</Badge>}
            {warning && <Badge tone="warning">{warning}</Badge>}
            {locked && (
              <Badge variant="plain" icon={<LockKeyhole />}>
                Zamčeno
              </Badge>
            )}
          </BadgeGroup>
        )}
        <BadgeGroup className="timetable-lesson-teacher">
          {teacher && (
            <Badge variant="plain" title={`Vyučující: ${teacher}`}>
              <span className="timetable-teacher-name">{surname}</span>
            </Badge>
          )}
        </BadgeGroup>
      </span>
    </>
  );
  return (
    <article
      className="timetable-lesson"
      data-selected={selected || undefined}
      data-warning={!!warning || undefined}
      data-cancelled={cancelled || undefined}
    >
      {onSelect ? (
        <button
          type="button"
          className="timetable-lesson-content"
          aria-description={teacher ? `Vyučující: ${teacher}` : undefined}
          aria-pressed={selected}
          onClick={onSelect}
        >
          {content}
        </button>
      ) : (
        <button
          type="button"
          className="timetable-lesson-content"
          onClick={() => setDetailOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={detailOpen}
          aria-description={teacher ? `Vyučující: ${teacher}` : undefined}
        >
          {content}
        </button>
      )}
      {!onSelect && (
        <Dialog
          open={detailOpen}
          onClose={() => setDetailOpen(false)}
          title={title}
          size={detail ? "standard" : "compact"}
          initialFocus="title"
          cancelLabel="Zavřít"
          showCancel
        >
          <div className="timetable-detail">
            {detail ?? (
              <BadgeGroup>
                {code && <Badge>{code}</Badge>}
                {group && <Badge kind="group">{group}</Badge>}
                {teacher && <Badge kind="person">{teacher}</Badge>}
                {room && <Badge kind="room">{room}</Badge>}
                {cancelled && <Badge>Zrušená výuka</Badge>}
                {warning && <Badge tone="warning">{warning}</Badge>}
              </BadgeGroup>
            )}
            {actions && <div className="timetable-detail-actions">{actions}</div>}
          </div>
        </Dialog>
      )}
    </article>
  );
}
