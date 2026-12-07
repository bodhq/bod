import {
  Badge,
  BadgeGroup,
  DetailList,
  Dialog,
  DialogActions,
  Skeleton,
  useTranslation,
} from "@bod/core";
import { LockKeyhole } from "lucide-react";
import { type ReactNode, useState } from "react";

import { teacherSurname } from "../names";

export function TimetableLesson({
  title,
  pending = false,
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
  pending?: boolean;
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
  const { t } = useTranslation("timetable");
  const [detailOpen, setDetailOpen] = useState(false);
  const surname = teacher ? teacherSurname(teacher) : undefined;
  const content = pending ? (
    <>
      <span className="timetable-lesson-subject">
        <Skeleton variant="title" />
        <Skeleton />
      </span>
      <span className="timetable-lesson-context">
        <Skeleton variant="badge" />
        <Skeleton variant="badge" />
      </span>
    </>
  ) : (
    <>
      <span className="sr-only">{onSelect ? "Vybrat hodinu:" : "Detail hodiny:"}</span>
      <span className="timetable-lesson-subject">
        <strong className={code ? "timetable-lesson-code" : undefined}>{code || title}</strong>
        {code && code !== title && <span className="timetable-lesson-name">{title}</span>}
      </span>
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
        {teacher && (
          <Badge
            variant="plain"
            className="timetable-lesson-teacher"
            title={`Vyučující: ${teacher}`}
          >
            <span className="timetable-teacher-name">{surname}</span>
          </Badge>
        )}
        {cancelled && <Badge className="timetable-lesson-status">Zrušená výuka</Badge>}
        {warning && (
          <Badge className="timetable-lesson-status" tone="warning">
            {warning}
          </Badge>
        )}
        {locked && (
          <Badge className="timetable-lesson-status" variant="plain" icon={<LockKeyhole />}>
            Zamčeno
          </Badge>
        )}
      </BadgeGroup>
    </>
  );
  return (
    <article
      className="timetable-lesson"
      data-selected={selected || undefined}
      data-warning={!!warning || undefined}
      data-cancelled={cancelled || undefined}
    >
      {pending ? (
        <div className="timetable-lesson-content" aria-hidden="true">
          {content}
        </div>
      ) : onSelect ? (
        <button
          tabIndex={0}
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
          tabIndex={0}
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
      {!pending && !onSelect && (
        <Dialog
          open={detailOpen}
          onClose={() => setDetailOpen(false)}
          title={title}
          size={detail ? "standard" : "compact"}
          initialFocus="title"
          cancelLabel="Zavřít"
          showCancel
        >
          <div className="ui-stack">
            {detail ?? (
              <>
                {(cancelled || warning) && (
                  <BadgeGroup>
                    {cancelled && <Badge tone="warning">{t("detail.cancelled")}</Badge>}
                    {warning && <Badge tone="warning">{warning}</Badge>}
                  </BadgeGroup>
                )}
                <DetailList
                  items={[
                    ...(code
                      ? [
                          {
                            key: "code",
                            label: t("detail.code"),
                            value: <Badge variant="plain">{code}</Badge>,
                          },
                        ]
                      : []),
                    ...(group
                      ? [
                          {
                            key: "group",
                            label: t("detail.group"),
                            value: (
                              <Badge variant="plain" kind="group">
                                {group}
                              </Badge>
                            ),
                          },
                        ]
                      : []),
                    ...(teacher
                      ? [
                          {
                            key: "teacher",
                            label: t("detail.teacher"),
                            value: (
                              <Badge variant="plain" kind="person">
                                {teacher}
                              </Badge>
                            ),
                          },
                        ]
                      : []),
                    ...(room
                      ? [
                          {
                            key: "room",
                            label: t("detail.room"),
                            value: (
                              <Badge variant="plain" kind="room">
                                {room}
                              </Badge>
                            ),
                          },
                        ]
                      : []),
                  ]}
                />
              </>
            )}
            {actions && (
              <DialogActions>
                <div className="form-actions">{actions}</div>
              </DialogActions>
            )}
          </div>
        </Dialog>
      )}
    </article>
  );
}
