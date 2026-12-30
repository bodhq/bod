import type { PointerEvent, ReactNode, Ref } from "react";

import {
  ActionDropdown,
  Badge,
  contextSurface,
  DetailList,
  DetailPopover,
  DragHandle,
  i18n as moduleI18n,
  NavigationButton,
  type RowAction,
  RowActionItems,
  Skeleton,
  Tooltip,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  CircleSlash,
  ClockArrowUp,
  DoorOpen,
  Pencil,
} from "lucide-react";
import { useState } from "react";

import { teacherSurname } from "../names";

type LessonProps = {
  title: string;
  pending?: boolean;
  code?: string;
  group?: string;
  groupLabel?: string;
  selectLabel?: string;
  hideRoom?: boolean;
  hideTeacher?: boolean;
  room?: string;
  teacher?: string;
  warning?: string;
  cancelled?: boolean;
  locked?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  contextActions?: { disabled: boolean; items: () => RowAction[] };
  id?: string;
  description?: string;
  dimmed?: boolean;
  status?: string;
  agendaNotice?: ReactNode;
  changes?: { teacher: boolean; room: boolean; time: boolean };
  drag?: (event: PointerEvent<HTMLButtonElement>) => void;
  dragging?: boolean;
  detail?: ReactNode;
};

export type CellLesson = LessonProps & { id: string; subjectId?: string };

// ve ctecim tydnu lze sbalit bezne soubehy. den a editor potrebuji vsechny cile.
export function TimetableCell({
  lessons,
  fold = false,
}: {
  lessons: CellLesson[];
  fold?: boolean;
}) {
  const { t } = useTranslation("timetable");
  const [expanded, setExpanded] = useState(false);
  const first = lessons[0];
  if (!first) return null;
  const split = lessons.length > 1;
  const hasNotice = lessons.some(
    (lesson) => lesson.cancelled || lesson.warning || lesson.status || lesson.locked,
  );
  const collapsible =
    fold && lessons.length > 2 && !hasNotice && !lessons.some((lesson) => lesson.dimmed);
  const shared =
    split &&
    !hasNotice &&
    first.subjectId &&
    lessons.every((lesson) => lesson.subjectId === first.subjectId);
  return (
    <div
      className="timetable-cell-stack"
      data-split={split || undefined}
      data-shared={shared || undefined}
    >
      {shared && (
        <strong className="timetable-shared-subject" aria-hidden="true">
          <span>{first.code || first.title}</span>
          <span>{first.title}</span>
        </strong>
      )}
      <div className="timetable-cell-lessons">
        {collapsible && !expanded && <TimetableLesson {...first} />}
        {collapsible && (
          <NavigationButton
            size="default"
            className="timetable-more"
            aria-expanded={expanded}
            aria-label={t(expanded ? "board.collapseLessons" : "board.expandLessons", {
              count: lessons.length - 1,
            })}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            {expanded ? t("board.less") : t("board.more", { count: lessons.length - 1 })}
          </NavigationButton>
        )}
        {(!collapsible || expanded) &&
          lessons.map((lesson) => <TimetableLesson key={lesson.id} {...lesson} />)}
      </div>
    </div>
  );
}

// pro hodinu v mrizce, doplnujici detail otevri pres DetailPopover.
export function TimetableLesson({
  title,
  pending = false,
  code,
  group,
  groupLabel,
  selectLabel,
  room,
  teacher,
  hideTeacher,
  hideRoom,
  warning,
  cancelled,
  locked,
  selected,
  onSelect,
  contextActions,
  id,
  description,
  dimmed,
  status,
  agendaNotice,
  changes,
  drag,
  dragging,
  detail,
}: LessonProps) {
  const { t } = useTranslation("timetable");

  const changedTeacher = changes?.teacher && teacher && !hideTeacher;
  const changedRoom = changes?.room && room && !hideRoom;
  const changeLabel = cancelled ? t("board.cancelled") : status;
  const ChangeIcon = cancelled
    ? CircleSlash
    : changes?.time
      ? ClockArrowUp
      : changes && !changes.room && !changes.teacher
        ? Pencil
        : undefined;
  const surname = teacher ? teacherSurname(teacher) : undefined;
  const content = pending ? (
    <>
      <span className="timetable-lesson-subject">
        <Skeleton grouped variant="title" />
        <Skeleton grouped />
      </span>
      <span className="timetable-lesson-context">
        <Skeleton grouped variant="value" />
        <Skeleton grouped variant="value" />
      </span>
    </>
  ) : (
    <>
      <span className="sr-only">
        {selectLabel ?? t(onSelect ? "copy.selectLesson" : "copy.lessonDetails")}
      </span>
      <span className="timetable-lesson-subject">
        {ChangeIcon && (
          <ChangeIcon className="timetable-change-icon" size={16} aria-hidden="true" />
        )}
        {changes?.teacher && !changedTeacher && (
          <ArrowLeftRight className="timetable-change-icon" size={16} aria-hidden="true" />
        )}
        {changes?.room && !changedRoom && (
          <DoorOpen className="timetable-change-icon" size={16} aria-hidden="true" />
        )}
        <strong className={code ? "timetable-lesson-code" : undefined}>{code || title}</strong>
        {code && code !== title && <span className="timetable-lesson-name">{title}</span>}
      </span>
      <ValueGroup className="timetable-lesson-context">
        {group && groupLabel !== "" && (
          <ValueText
            className="timetable-context-group"
            title={moduleI18n.t("timetable:copy.classGroup", { value0: group })}
          >
            <span className="timetable-context-label">
              {groupLabel ? (
                <>
                  <span className="timetable-group-short">
                    {t("board.shortGroup", { name: groupLabel })}
                  </span>
                  <span className="timetable-group-letter">{groupLabel}</span>
                  <span className="timetable-group-name">
                    {t("board.subgroup", { name: groupLabel })}
                  </span>
                </>
              ) : (
                group
              )}
            </span>
          </ValueText>
        )}
        {room && !hideRoom && !(agendaNotice && changedRoom) && (
          <ValueText
            className="timetable-context-room"
            title={
              changedRoom
                ? `${t("board.roomChange")} · ${room}`
                : moduleI18n.t("timetable:copy.room2", { value0: room })
            }
          >
            {changedRoom && (
              <DoorOpen className="timetable-change-icon" size={14} aria-hidden="true" />
            )}
            <span className="timetable-context-label">{room}</span>
          </ValueText>
        )}
        {teacher && !hideTeacher && !(agendaNotice && changedTeacher) && (
          <ValueText
            className="timetable-lesson-teacher"
            title={
              changedTeacher
                ? `${t("board.teacherChange")} · ${teacher}`
                : moduleI18n.t("timetable:copy.teacher", { value0: teacher })
            }
          >
            {changedTeacher && (
              <ArrowLeftRight className="timetable-change-icon" size={14} aria-hidden="true" />
            )}
            <span className="timetable-teacher-name">{surname}</span>
          </ValueText>
        )}
        {status && !agendaNotice && (
          <ValueText
            className={
              changes ? "timetable-lesson-status timetable-change-label" : "timetable-lesson-status"
            }
            tone="info"
          >
            {status}
          </ValueText>
        )}
        {cancelled && !agendaNotice && (
          <ValueText className="timetable-lesson-status timetable-change-label" tone="warning">
            {t("board.cancelled")}
          </ValueText>
        )}
        {warning && (
          <ValueText className="timetable-lesson-status" tone="warning" title={warning}>
            {t("lesson.review")}
          </ValueText>
        )}
        {locked && (
          <ValueText className="timetable-lesson-status" kind="locked">
            {moduleI18n.t("timetable:copy.locked")}
          </ValueText>
        )}
      </ValueGroup>
      {agendaNotice}
    </>
  );
  const selectButton = (ref?: Ref<HTMLButtonElement>, controls?: string) => (
    <Tooltip label={warning ?? description ?? title}>
      <button
        ref={ref}
        aria-controls={controls}
        tabIndex={0}
        type="button"
        className="timetable-lesson-content"
        aria-description={
          [teacher && moduleI18n.t("timetable:copy.teacher", { value0: teacher }), description]
            .filter(Boolean)
            .join(", ") || undefined
        }
        aria-pressed={selected}
        data-drag-source={!!drag || undefined}
        onPointerDown={drag}
        onClick={onSelect}
      >
        {drag && <DragHandle touchOnly />}
        {content}
      </button>
    </Tooltip>
  );
  return (
    <article
      {...(!pending && (!onSelect || (contextActions && !contextActions.disabled))
        ? contextSurface
        : {})}
      className="timetable-lesson"
      data-lesson-id={id}
      data-dimmed={dimmed || undefined}
      data-dragging={dragging || undefined}
      data-selected={selected || undefined}
      data-warning={!!warning || undefined}
      data-status={!!status || undefined}
      data-cancelled={cancelled || undefined}
    >
      {pending ? (
        <div className="timetable-lesson-content" aria-hidden="true">
          {content}
        </div>
      ) : onSelect ? (
        contextActions ? (
          <ActionDropdown
            contextual={!contextActions.disabled}
            lazy
            label={title}
            trigger={({ ref, "aria-controls": controls }) => selectButton(ref, controls)}
          >
            {(close) => <RowActionItems actions={contextActions.items()} close={close} />}
          </ActionDropdown>
        ) : (
          selectButton()
        )
      ) : (
        <DetailPopover
          title={title}
          trigger={(props) => (
            <Tooltip
              side="bottom"
              label={[title, !hideTeacher && teacher, changeLabel, warning]
                .filter(Boolean)
                .join(" · ")}
            >
              <button
                {...props}
                type="button"
                tabIndex={0}
                className="timetable-lesson-content"
                aria-description={
                  [teacher, group, description].filter(Boolean).join(", ") || undefined
                }
              >
                {content}
              </button>
            </Tooltip>
          )}
        >
          {detail ?? (
            <>
              {description && <ValueText kind="time">{description}</ValueText>}
              {(cancelled || warning || status) && (
                <ValueGroup>
                  {status && (
                    <Badge kind="status" tone="info">
                      {status}
                    </Badge>
                  )}
                  {cancelled && (
                    <Badge kind="status" tone="warning">
                      {t("detail.cancelled")}
                    </Badge>
                  )}
                  {warning && (
                    <ValueText emphasis tone="warning">
                      {warning}
                    </ValueText>
                  )}
                </ValueGroup>
              )}
              <DetailList
                layout="summary"
                items={[
                  ...(code
                    ? [
                        {
                          key: "code",
                          kind: "code" as const,
                          label: t("detail.code"),
                          value: <ValueText>{code}</ValueText>,
                        },
                      ]
                    : []),
                  ...(group
                    ? [
                        {
                          key: "group",
                          kind: "group" as const,
                          label: t("detail.group"),
                          value: <ValueText>{group}</ValueText>,
                        },
                      ]
                    : []),
                  ...(teacher
                    ? [
                        {
                          key: "teacher",
                          kind: "person" as const,

                          label: t("detail.teacher"),
                          value: <ValueText>{teacher}</ValueText>,
                        },
                      ]
                    : []),
                  ...(room
                    ? [
                        {
                          key: "room",
                          kind: "room" as const,
                          label: t("detail.room"),
                          value: <ValueText>{room}</ValueText>,
                        },
                      ]
                    : []),
                ]}
              />
            </>
          )}
        </DetailPopover>
      )}
    </article>
  );
}
