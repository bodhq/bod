import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  Badge,
  Button,
  Checkbox,
  ChoiceGroup,
  EmptyState,
  Input,
  Pagination,
  RecordRow,
  timeLabel,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { needsSubstitution, substitutionLessonKey } from "./model";

export function SubstitutionLessons({
  lessons,
  selected,
  onSelect,
  onEdit,
  onRecommend,
  pending,
}: {
  lessons: ScheduleLesson[];
  selected: string[];
  onSelect: (ids: string[]) => void;
  onEdit: () => void;
  onRecommend: (lesson: ScheduleLesson, replace: "teacher" | "room") => void;
  pending: boolean;
}) {
  const { t, i18n } = useTranslation("timetable");
  const [mode, setMode] = useState<"needs" | "all" | "changed">("needs");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState({ scope: "", offset: 0 });
  const scope = `${mode}:${search}:${lessons.map(substitutionLessonKey).join(",")}`;
  const matching = lessons
    .filter(
      (lesson) =>
        (mode === "all" || (mode === "needs" ? needsSubstitution(lesson) : !!lesson.change_type)) &&
        [lesson.subject_name, lesson.group_name, lesson.teacher_name, lesson.room_code ?? ""]
          .join(" ")
          .toLocaleLowerCase(i18n.resolvedLanguage)
          .includes(search.trim().toLocaleLowerCase(i18n.resolvedLanguage)),
    )
    .sort(
      (a, b) => a.starts_at.localeCompare(b.starts_at) || a.group_name.localeCompare(b.group_name),
    );
  const offset = page.scope === scope && page.offset < matching.length ? page.offset : 0;
  const chosen = lessons.filter((lesson) => selected.includes(substitutionLessonKey(lesson)));
  return (
    <div className="ui-stack">
      <ChoiceGroup
        label={t("substitute.filter")}
        value={mode}
        onChange={setMode}
        options={(["needs", "all", "changed"] as const).map((value) => ({
          value,
          label: t(`substitute.filter.${value}`),
        }))}
      />
      <Input
        type="search"
        label={t("substitute.search")}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {!!chosen.length && (
        <div className="page-actions">
          <Button disabled={chosen.length > 100} onClick={onEdit}>
            {t("substitute.changeSelected", { count: chosen.length })}
          </Button>
          <Button variant="secondary" onClick={() => onSelect([])}>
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
            mode !== "all" ? (
              <Button variant="secondary" onClick={() => setMode("all")}>
                {t("substitute.filter.all")}
              </Button>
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
                        date: new Date(lesson.starts_at).toLocaleString(i18n.resolvedLanguage),
                      })}
                      checked={selected.includes(id)}
                      onChange={(event) =>
                        onSelect(
                          event.target.checked
                            ? [...selected, id]
                            : selected.filter((value) => value !== id),
                        )
                      }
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
