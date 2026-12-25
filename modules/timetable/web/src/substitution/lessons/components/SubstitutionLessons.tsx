import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  ClearFiltersButton,
  EmptyState,
  MoreRows,
  NavigationButton,
  RecordRow,
  schoolTimeZone,
  timeLabel,
  useTranslation,
  ValueText,
} from "@bod/core";
import { DoorOpen, UserRound } from "lucide-react";

import { lessonChangeLimit } from "../../api";
import { useLessonList } from "../hooks/useLessonList";
import { needsSubstitution, substitutionLessonKey } from "../model";

export function SubstitutionLessons({
  lessons,
  search,
  clearSearch,
  selected,
  onSelect,
  onEdit,
  onRecommend,
  pending,
}: {
  lessons: ScheduleLesson[];
  search: string;
  clearSearch: () => void;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onEdit: () => void;
  onRecommend: (lesson: ScheduleLesson, replace: "teacher" | "room") => void;
  pending: boolean;
}) {
  const { t, i18n } = useTranslation("timetable");
  const dayLabel = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const { selection, chosen, lists, mode, changeFilter, hidden, days, matching, continuation } =
    useLessonList(lessons, search, selected, clearSearch);
  return (
    <div className="ui-stack" data-compact="true">
      <ChoiceGroup
        stretch={false}
        layout="wrap"
        variant="filter"
        label={t("substitute.filter")}
        value={mode}
        onChange={changeFilter}
        options={[
          ...(mode === "focus" ? [{ value: "focus" as const, label: t("board.focus") }] : []),
          ...(["needs", "all", "changed"] as const).map((value) => ({
            value,
            label: t(`substitute.filter.${value}`, { count: lists[value].length }),
          })),
          ...(chosen.length
            ? [
                {
                  value: "selected" as const,
                  label: t("substitute.selection", { count: chosen.length }),
                },
              ]
            : []),
        ]}
      />
      {!!chosen.length && (
        <div className="page-actions">
          {hidden ? (
            <NavigationButton size="default" onClick={() => changeFilter("selected")}>
              {t("substitute.showHidden", { count: hidden })}
            </NavigationButton>
          ) : (
            <Button disabled={chosen.length > lessonChangeLimit} onClick={onEdit}>
              {t("substitute.changeSelected", { count: chosen.length })}
            </Button>
          )}
          {chosen.length > lessonChangeLimit && (
            <p role="status">{t("substitute.selectionLimit", { limit: lessonChangeLimit })}</p>
          )}
          <Button
            variant="secondary"
            onClick={() => {
              if (mode === "selected") changeFilter("all");
              onSelect([]);
            }}
          >
            {t("substitute.clearSelection")}
          </Button>
        </div>
      )}
      {!matching.length ? (
        <EmptyState
          title={t(
            mode === "needs" && !search ? "substitute.noAttention" : "substitute.noMatching",
          )}
          action={
            mode !== "all" || search ? (
              <ClearFiltersButton
                onClick={() => {
                  changeFilter("all");
                  clearSearch();
                }}
              >
                {t("substitute.filter.all", { count: lessons.length })}
              </ClearFiltersButton>
            ) : undefined
          }
        />
      ) : (
        <>
          {[...days].map(([day, rows]) => (
            <section key={day} className="ui-stack" data-compact="true">
              <h3 className="font-semibold">
                <time dateTime={day}>{dayLabel.format(new Date(day))}</time>
              </h3>
              <ul className="ui-plain-list">
                {rows.map((lesson) => {
                  const id = substitutionLessonKey(lesson);
                  const unresolved = needsSubstitution(lesson) ? lesson.unresolved_reasons : [];
                  const changes = (["teacher", "room"] as const)
                    .map((replace) => ({
                      replace,
                      label: t(`substitute.${replace}`),
                      needed: unresolved.includes(
                        replace === "teacher" ? "teacher_unavailable" : "room_unavailable",
                      ),
                      icon: replace === "teacher" ? UserRound : DoorOpen,
                    }))
                    .sort((a, b) => Number(b.needed) - Number(a.needed));
                  return (
                    <RecordRow
                      key={id}
                      title={
                        <Checkbox
                          label={
                            <span className="flex flex-wrap items-center gap-x-3">
                              <span>
                                {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
                              </span>
                              <strong>
                                {t("analysis.source", {
                                  subject: lesson.subject_name,
                                  group: lesson.group_name,
                                })}
                              </strong>
                            </span>
                          }
                          aria-label={t("commands.lessonChoice", {
                            subject: lesson.subject_name,
                            group: lesson.group_name,
                            date: new Date(lesson.starts_at).toLocaleString(i18n.resolvedLanguage, {
                              timeZone: schoolTimeZone(),
                            }),
                          })}
                          checked={selection.has(id)}
                          onChange={(event) => {
                            if (!event.target.checked && mode === "selected" && chosen.length === 1)
                              changeFilter("all");
                            onSelect(
                              event.target.checked
                                ? [...selected, id]
                                : selected.filter((value) => value !== id),
                            );
                          }}
                        />
                      }
                      metadata={
                        lesson.change_type ? (
                          <ValueText
                            emphasis
                            tone={lesson.change_type === "cancelled" ? "neutral" : "info"}
                          >
                            {t(
                              lesson.change_type === "cancelled"
                                ? "detail.cancelled"
                                : "detail.modified",
                            )}
                          </ValueText>
                        ) : undefined
                      }
                      actions={
                        lesson.change_type !== "cancelled" ? (
                          <div className="page-actions">
                            {changes.map(({ replace, label, needed, icon: Icon }) => (
                              <NavigationButton
                                key={replace}
                                size={needed || !unresolved.length ? "default" : "icon"}
                                aria-label={label}
                                aria-description={[
                                  lesson.subject_name,
                                  lesson.group_name,
                                  timeLabel(lesson.starts_at),
                                ].join(", ")}
                                title={label}
                                disabled={pending}
                                onClick={() => onRecommend(lesson, replace)}
                              >
                                <Icon size={16} aria-hidden="true" />
                                {(needed || !unresolved.length) && label}
                              </NavigationButton>
                            ))}
                          </div>
                        ) : undefined
                      }
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          {[
                            lesson.teacher_name,
                            lesson.room_code ?? lesson.room_name ?? t("studio.noRoom"),
                          ].join(", ")}
                        </span>
                        {unresolved.map((reason) => (
                          <ValueText emphasis key={reason} tone="warning">
                            {t(`substitute.${reason}`)}
                          </ValueText>
                        ))}
                      </div>
                    </RecordRow>
                  );
                })}
              </ul>
            </section>
          ))}
          <MoreRows {...continuation} />
        </>
      )}
    </div>
  );
}
