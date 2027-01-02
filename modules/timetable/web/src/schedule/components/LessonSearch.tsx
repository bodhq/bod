import {
  ChoiceGroup,
  dateLabel,
  Input,
  MoreRows,
  observeScrollEdges,
  SelectionButton,
  schoolDay,
  timeLabel,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useMemo, useRef, useState } from "react";

import { type BoardLesson, isCancelled, lessonKey, lessonRoom } from "../board-lesson";
import { lessonMatcher, normalize } from "../entities";

const pageSize = 20;

export function LessonSearch({
  prioritizeToday,
  lessons,
  onChoose,
  status,
}: {
  prioritizeToday: boolean;
  lessons: readonly BoardLesson[];
  onChoose: (lesson: BoardLesson) => void;
  status: (lesson: BoardLesson) => string | undefined;
}) {
  const { t } = useTranslation("timetable");
  const [term, setTerm] = useState("");
  const [kind, setKind] = useState<"all" | "changed">("all");
  const [offset, setOffset] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  // poradi zmrazime po dobu otevreni, aby se pri zvoneni nezmenil cil klavesy enter
  const [openedAt] = useState(Date.now);
  const { matches, labels } = useMemo(() => {
    const query = normalize(term);
    const sorted = lessons
      .filter(lessonMatcher(query, kind === "changed"))
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    const labels = new Map<BoardLesson, "copy.now" | "board.nextLesson">();
    if (!prioritizeToday || query || kind !== "all") return { matches: sorted, labels };
    const today = schoolDay(new Date(openedAt).toISOString());
    let nextStart: number | undefined;
    for (const lesson of sorted) {
      const start = Date.parse(lesson.starts_at);
      if (nextStart !== undefined && start > nextStart) break;
      if (
        isCancelled(lesson) ||
        Date.parse(lesson.ends_at) <= openedAt ||
        schoolDay(lesson.starts_at) !== today
      )
        continue;
      if (start > openedAt) nextStart = start;
      labels.set(lesson, start > openedAt ? "board.nextLesson" : "copy.now");
    }
    return {
      matches: [...labels.keys(), ...sorted.filter((lesson) => !labels.has(lesson))],
      labels,
    };
  }, [lessons, term, kind, openedAt, prioritizeToday]);
  return (
    <fieldset
      className="ui-stack"
      aria-label={t("board.filter")}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.defaultPrevented) return;
        const field = event.target === input.current;
        if (field && event.key === "Enter") {
          event.preventDefault();
          const lesson = event.shiftKey ? matches.at(-1) : matches[0];
          if (lesson) onChoose(lesson);
          return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        const items = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-result]"),
        );
        const index = items.indexOf(event.target as HTMLButtonElement);
        if (!field && index < 0) return;
        event.preventDefault();
        if (event.key === "ArrowUp" && index === 0) input.current?.focus();
        else items[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
      }}
    >
      <div className="schedule-lookup">
        <Input
          ref={input}
          type="search"
          searchVariant="results"
          aria-label={t("board.filter")}
          placeholder={t("board.filter")}
          value={term}
          onChange={(event) => {
            setTerm(event.target.value);
            setOffset(0);
          }}
        />
        <ChoiceGroup<"all" | "changed">
          variant="categories"
          label={t("board.filter")}
          value={kind}
          options={[
            { value: "all", label: t("board.allLessons") },
            { value: "changed", label: t("board.changes") },
          ]}
          onChange={(value) => {
            setKind(value);
            setOffset(0);
          }}
        />
      </div>
      <div
        ref={observeScrollEdges}
        className="schedule-results ui-stack"
        data-spacing="label"
        key={kind + term}
      >
        <p role="status" className="ui-option-heading">
          {matches.length
            ? t("board.results", { count: matches.length, total: lessons.length })
            : t("board.noMatches")}
        </p>
        {matches.slice(0, offset + pageSize).map((lesson) => {
          const label = labels.get(lesson);
          const cancelled = isCancelled(lesson);
          const notice = cancelled
            ? t("board.cancelled")
            : lesson.unresolved_reasons?.length
              ? t("lesson.review")
              : status(lesson);
          return (
            <SelectionButton
              key={lessonKey(lesson)}
              data-result=""
              variant="row"
              selected={false}
              onClick={() => onChoose(lesson)}
            >
              <span className="ui-stack" data-spacing="label">
                <strong>
                  {label
                    ? t("board.lessonWithTiming", { label: t(label), value: lesson.subject_name })
                    : lesson.subject_name}
                </strong>
                <span>
                  {t("board.timing", {
                    day: dateLabel(lesson.starts_at),
                    from: timeLabel(lesson.starts_at),
                    to: timeLabel(lesson.ends_at),
                  })}
                </span>
                <span>
                  {[lessonRoom(lesson), lesson.group_name, lesson.teacher_name]
                    .filter(Boolean)
                    .join(", ")}
                </span>
                {notice && (
                  <ValueText
                    tone={cancelled || lesson.unresolved_reasons?.length ? "warning" : "info"}
                  >
                    {notice}
                  </ValueText>
                )}
              </span>
            </SelectionButton>
          );
        })}
        <MoreRows offset={offset} total={matches.length} pageSize={pageSize} onChange={setOffset} />
      </div>
    </fieldset>
  );
}
