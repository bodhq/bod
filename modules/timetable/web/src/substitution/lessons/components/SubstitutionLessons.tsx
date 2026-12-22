import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  Badge,
  Button,
  Checkbox,
  ChoiceGroup,
  EmptyState,
  MoreRows,
  NavigationButton,
  RecordRow,
  schoolTimeZone,
  timeLabel,
  useTranslation,
} from "@bod/core";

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
    <div className="ui-stack">
      <ChoiceGroup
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
              <NavigationButton
                size="default"
                onClick={() => {
                  changeFilter("all");
                  clearSearch();
                }}
              >
                {t("substitute.filter.all", { count: lessons.length })}
              </NavigationButton>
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
                  return (
                    <RecordRow
                      key={id}
                      title={
                        <Checkbox
                          label={t("analysis.source", {
                            subject: lesson.subject_name,
                            group: lesson.group_name,
                          })}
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
                          <Badge
                            kind="status"
                            tone={lesson.change_type === "cancelled" ? "neutral" : "info"}
                          >
                            {t(
                              lesson.change_type === "cancelled"
                                ? "detail.cancelled"
                                : "detail.modified",
                            )}
                          </Badge>
                        ) : undefined
                      }
                      actions={
                        lesson.change_type !== "cancelled" ? (
                          <div className="page-actions">
                            {(["teacher", "room"] as const).map((replace) => (
                              <Button
                                key={replace}
                                variant="secondary"
                                disabled={pending}
                                onClick={() => onRecommend(lesson, replace)}
                              >
                                {t(`substitute.${replace}`)}
                              </Button>
                            ))}
                          </div>
                        ) : undefined
                      }
                    >
                      <p>
                        {timeLabel(lesson.starts_at)}
                        {"–"}
                        {timeLabel(lesson.ends_at)}
                      </p>
                      <p>
                        {lesson.teacher_name}
                        {", "}
                        {lesson.room_code ?? lesson.room_name ?? t("studio.noRoom")}
                      </p>
                      {needsSubstitution(lesson) &&
                        lesson.unresolved_reasons.map((reason) => (
                          <p key={reason}>
                            <strong>{t(`analysis.${reason}`)}</strong>
                          </p>
                        ))}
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
