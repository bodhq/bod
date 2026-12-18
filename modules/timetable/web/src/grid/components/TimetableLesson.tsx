import type { DragEvent, ReactNode, Ref } from "react";

import {
  ActionDropdown,
  Badge,
  BadgeGroup,
  contextSurface,
  DetailList,
  i18n as moduleI18n,
  NavigationButton,
  PanelHeader,
  Popover,
  type RowAction,
  RowActionItems,
  Skeleton,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { LockKeyhole, X } from "lucide-react";

import { teacherSurname } from "../names";

type LessonProps = {
  title: string;
  pending?: boolean;
  code?: string;
  group?: string;
  groupLabel?: string;
  selectLabel?: string;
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
  drag?: (event: DragEvent<HTMLButtonElement>) => void;
  dragging?: boolean;
  detail?: ReactNode;
};

export type CellLesson = LessonProps & { id: string; subjectId?: string };

export function TimetableCell({ lessons }: { lessons: CellLesson[] }) {
  const first = lessons[0];
  if (!first) return null;
  const split = lessons.length > 1;
  const shared =
    split &&
    first.subjectId &&
    lessons.every(
      (lesson) =>
        lesson.subjectId === first.subjectId &&
        !lesson.status &&
        !lesson.cancelled &&
        !lesson.warning &&
        !lesson.locked,
    );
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
      <div className="timetable-cell-lessons" data-pair={lessons.length === 2 || undefined}>
        {lessons.map((lesson) => (
          <TimetableLesson key={lesson.id} {...lesson} />
        ))}
      </div>
    </div>
  );
}

export function TimetableLesson({
  title,
  pending = false,
  code,
  group,
  groupLabel,
  selectLabel,
  room,
  teacher,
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
  drag,
  dragging,
  detail,
}: LessonProps) {
  const { t } = useTranslation("timetable");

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
                  <span className="timetable-group-short">{groupLabel}</span>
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
        {status && (
          <ValueText className="timetable-lesson-status" tone="info">
            {status}
          </ValueText>
        )}
        {cancelled && (
          <ValueText className="timetable-lesson-status" tone="warning">
            {t("board.cancelled")}
          </ValueText>
        )}
        {warning && (
          <ValueText className="timetable-lesson-status" tone="warning" title={warning}>
            {t("lesson.review")}
          </ValueText>
        )}
        {locked && (
          <ValueText className="timetable-lesson-status" icon={<LockKeyhole />}>
            {moduleI18n.t("timetable:copy.locked")}
          </ValueText>
        )}
      </ValueGroup>
    </>
  );
  const selectButton = (ref?: Ref<HTMLButtonElement>, controls?: string) => (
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
      draggable={!!drag}
      onDragStart={drag}
      title={warning ?? description ?? title}
      onClick={onSelect}
    >
      {content}
    </button>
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
        <Popover
          contextual
          lazy
          label={title}
          size="detail"
          trigger={(props) => (
            <button
              {...props}
              type="button"
              tabIndex={0}
              className="timetable-lesson-content"
              aria-description={
                [teacher, group, description].filter(Boolean).join(", ") || undefined
              }
              title={[title, group, teacher, room, description].filter(Boolean).join(", ")}
            >
              {content}
            </button>
          )}
        >
          {(close) => (
            <div className="ui-stack">
              <PanelHeader
                actionLayout="fixed"
                title={title}
                actions={
                  <NavigationButton aria-label={t("copy.close")} onClick={close}>
                    <X size={17} />
                  </NavigationButton>
                }
              />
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
                    layout="pairs"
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
                              fullWidth: true,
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
            </div>
          )}
        </Popover>
      )}
    </article>
  );
}
