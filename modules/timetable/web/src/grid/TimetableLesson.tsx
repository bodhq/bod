import {
  Badge,
  BadgeGroup,
  DetailList,
  Dialog,
  DialogActions,
  i18n as moduleI18n,
  Skeleton,
  useTranslation,
  ValueText,
} from "@bod/core";
import { LockKeyhole } from "lucide-react";
import { type ReactNode, useState } from "react";

import { teacherSurname } from "./names";

export function TimetableLesson({
  title,
  pending = false,
  code,
  group,
  groupLabel,
  compact = false,
  layout = "standard",
  selectLabel,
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
  groupLabel?: string;
  compact?: boolean;
  layout?: "standard" | "editor";
  selectLabel?: string;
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
      <span className="sr-only">
        {selectLabel ?? t(onSelect ? "copy.selectLesson" : "copy.lessonDetails")}
      </span>
      <span className="timetable-lesson-subject">
        <strong className={code ? "timetable-lesson-code" : undefined}>{code || title}</strong>
        {code && code !== title && (
          <span className={compact ? "sr-only" : "timetable-lesson-name"}>{title}</span>
        )}
      </span>
      <BadgeGroup className="timetable-lesson-context">
        {group && groupLabel !== "" && (
          <ValueText
            className="timetable-context-group"
            title={moduleI18n.t("timetable:copy.classGroup", { value0: group })}
          >
            <span className="timetable-context-label">{groupLabel ?? group}</span>
          </ValueText>
        )}
        {room && (
          <ValueText
            className="timetable-context-room"
            title={moduleI18n.t("timetable:copy.room2", { value0: room })}
          >
            <span className="timetable-context-label">{room}</span>
          </ValueText>
        )}
        {teacher && (
          <ValueText
            className="timetable-lesson-teacher"
            title={moduleI18n.t("timetable:copy.teacher", { value0: teacher })}
          >
            <span className="timetable-teacher-name">{surname}</span>
          </ValueText>
        )}
        {cancelled && (
          <Badge kind="status" className="timetable-lesson-status">
            {moduleI18n.t("timetable:copy.cancelledLesson")}
          </Badge>
        )}
        {warning && (
          <Badge kind="status" className="timetable-lesson-status" tone="warning" title={warning}>
            {t("lesson.review")}
          </Badge>
        )}
        {locked && (
          <ValueText className="timetable-lesson-status" icon={<LockKeyhole />}>
            {moduleI18n.t("timetable:copy.locked")}
          </ValueText>
        )}
      </BadgeGroup>
    </>
  );
  return (
    <article
      className="timetable-lesson"
      data-compact={compact || undefined}
      data-layout={layout}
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
          aria-description={
            teacher ? moduleI18n.t("timetable:copy.teacher", { value0: teacher }) : undefined
          }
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
          aria-description={
            teacher ? moduleI18n.t("timetable:copy.teacher", { value0: teacher }) : undefined
          }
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
          cancelLabel={moduleI18n.t("timetable:copy.close")}
          showCancel
        >
          <div className="ui-stack">
            {detail ?? (
              <>
                {(cancelled || warning) && (
                  <BadgeGroup>
                    {cancelled && (
                      <Badge kind="status" tone="warning">
                        {t("detail.cancelled")}
                      </Badge>
                    )}
                    {warning && (
                      <Badge kind="status" tone="warning">
                        {warning}
                      </Badge>
                    )}
                  </BadgeGroup>
                )}
                <DetailList
                  items={[
                    ...(code
                      ? [
                          {
                            key: "code",
                            label: t("detail.code"),
                            value: <ValueText>{code}</ValueText>,
                          },
                        ]
                      : []),
                    ...(group
                      ? [
                          {
                            key: "group",
                            label: t("detail.group"),
                            value: <ValueText>{group}</ValueText>,
                          },
                        ]
                      : []),
                    ...(teacher
                      ? [
                          {
                            key: "teacher",
                            label: t("detail.teacher"),
                            value: <ValueText>{teacher}</ValueText>,
                          },
                        ]
                      : []),
                    ...(room
                      ? [
                          {
                            key: "room",
                            label: t("detail.room"),
                            value: <ValueText>{room}</ValueText>,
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
