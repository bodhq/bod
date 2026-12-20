import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  DateText,
  DayPages,
  EmptyState,
  Input,
  SelectionButton,
  textMatcher,
  useTranslation,
} from "@bod/core";
import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

import { substitutionLessonKey } from "../../lessons/model";
import { RequestLessonTime } from "./RequestLessonTime";

const startTime = (lesson: ScheduleLesson) => lesson.starts_at;
export function RequestLessons({
  lessons,
  active,
  disabled,
  onSelect,
}: {
  lessons: ScheduleLesson[];
  active?: string;
  disabled: boolean;
  onSelect: (lesson: ScheduleLesson) => void;
}) {
  const { t } = useTranslation("timetable");
  const [search, setSearch] = useState("");
  const visible = useMemo(() => {
    const matches = textMatcher(search, "words");
    return lessons
      .filter((lesson) =>
        matches(
          [lesson.subject_name, lesson.group_name, lesson.room_code, lesson.room_name].join(" "),
        ),
      )
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  }, [lessons, search]);
  return (
    <>
      <Input
        type="search"
        label={t("requests.search")}
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
        }}
      />
      {!visible.length && <EmptyState title={t("requests.noMatch")} />}
      <DayPages key={search} items={visible} instant={startTime} label={t("requests.new")}>
        {(day, items) => (
          <section key={day} className="ui-stack" data-compact="true">
            <h3 className="font-semibold">
              <DateText value={day} />
            </h3>
            <ul className="ui-plain-list ui-selection-list">
              {items.map((lesson) => (
                <li key={substitutionLessonKey(lesson)}>
                  <SelectionButton
                    variant="list"
                    data-pane-trigger
                    disabled={disabled}
                    selected={active === substitutionLessonKey(lesson)}
                    onClick={() => onSelect(lesson)}
                  >
                    <span className="ui-stack flex-1 text-left">
                      <strong>{lesson.subject_name}</strong>
                      <RequestLessonTime lesson={lesson} />
                    </span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </SelectionButton>
                </li>
              ))}
            </ul>
          </section>
        )}
      </DayPages>
    </>
  );
}
