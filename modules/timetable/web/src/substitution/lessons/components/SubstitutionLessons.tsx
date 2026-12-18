import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  Badge,
  Button,
  Checkbox,
  ChoiceGroup,
  EmptyState,
  NavigationButton,
  Pagination,
  RecordRow,
  schoolTimeZone,
  timeLabel,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { normalize } from "../../../schedule/entities";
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
  const [focus, setFocus] = useQueryValue("focusLesson");
  const selection = new Set(selected);
  const chosen = lessons.filter((lesson) => selection.has(substitutionLessonKey(lesson)));
  const lists = {
    all: lessons,
    changed: lessons.filter((lesson) => lesson.change_type),
    needs: lessons.filter(needsSubstitution),
    selected: chosen,
  };
  const [filter, setMode] = useState<keyof typeof lists>(lists.needs.length ? "needs" : "all");
  const mode = focus ? "focus" : filter === "selected" && !chosen.length ? "all" : filter;
  const [page, setPage] = useState({ scope: "", offset: 0 });
  const term = normalize(search);
  const matching = (mode === "focus" ? lessons : lists[mode])
    .filter((lesson) => {
      if (mode === "focus" && substitutionLessonKey(lesson) !== focus) return false;
      return (
        !term ||
        normalize(
          [
            lesson.subject_name,
            lesson.subject_code,
            lesson.group_name,
            ...(lesson.classes ?? []).map((row) => row.name),
            lesson.teacher_name,
            lesson.room_code,
            lesson.room_name,
          ].join(" "),
        ).includes(term)
      );
    })
    .sort(
      (a, b) => a.starts_at.localeCompare(b.starts_at) || a.group_name.localeCompare(b.group_name),
    );
  const scope = `${mode}:${search}:${focus}`;
  const offset = page.scope === scope && page.offset < matching.length ? page.offset : 0;
  const hidden =
    chosen.length -
    matching.filter((lesson) => selection.has(substitutionLessonKey(lesson))).length;
  function showSelected() {
    clearSearch();
    setMode("selected");
    setPage({ scope: "", offset: 0 });
    if (focus) setFocus("", {}, { replace: true });
  }
  return (
    <div className="ui-stack">
      <ChoiceGroup
        variant="filter"
        label={t("substitute.filter")}
        value={mode}
        onChange={(value) => {
          if (value !== "focus") {
            if (value === "selected") return showSelected();
            setMode(value);
            if (focus) setFocus("", {}, { replace: true });
          }
        }}
        options={[
          ...(focus ? [{ value: "focus" as const, label: t("board.focus") }] : []),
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
            <NavigationButton size="default" onClick={showSelected}>
              {t("substitute.showHidden", { count: hidden })}
            </NavigationButton>
          ) : (
            <Button disabled={chosen.length > 100} onClick={onEdit}>
              {t("substitute.changeSelected", { count: chosen.length })}
            </Button>
          )}
          {chosen.length > 100 && <p role="status">{t("substitute.selectionLimit")}</p>}
          <Button
            variant="secondary"
            onClick={() => {
              if (filter === "selected") setMode("all");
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
                  setMode("all");
                  clearSearch();
                  if (focus) setFocus("", {}, { replace: true });
                }}
              >
                {t("substitute.filter.all", { count: lessons.length })}
              </NavigationButton>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul className="ui-plain-list">
            {matching.slice(offset, offset + 20).map((lesson) => {
              const id = substitutionLessonKey(lesson);
              return (
                <RecordRow
                  key={id}
                  title={
                    <Checkbox
                      label={lesson.subject_name}
                      aria-label={t("commands.lessonChoice", {
                        subject: lesson.subject_name,
                        group: lesson.group_name,
                        date: new Date(lesson.starts_at).toLocaleString(i18n.resolvedLanguage, {
                          timeZone: schoolTimeZone(),
                        }),
                      })}
                      checked={selection.has(id)}
                      onChange={(event) => {
                        if (!event.target.checked && filter === "selected" && chosen.length === 1)
                          setMode("all");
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
                    {new Date(lesson.starts_at).toLocaleDateString(i18n.resolvedLanguage, {
                      timeZone: schoolTimeZone(),
                      weekday: "short",
                      day: "numeric",
                      month: "numeric",
                    })}
                    {", "}
                    {timeLabel(lesson.starts_at)}
                    {"–"}
                    {timeLabel(lesson.ends_at)}
                  </p>
                  <p>
                    {[lesson.group_name, lesson.teacher_name].join(", ")}
                    {", "}
                    {lesson.room_code ?? t("studio.noRoom")}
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
          <Pagination
            offset={offset}
            count={Math.min(20, matching.length - offset)}
            total={matching.length}
            pageSize={20}
            onChange={(value) => setPage({ scope, offset: value })}
          />
        </>
      )}
    </div>
  );
}
