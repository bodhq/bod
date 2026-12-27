import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  DateText,
  DayPages,
  EmptyState,
  Input,
  ItemTitle,
  PaneItem,
  SelectionList,
  useTranslation,
} from "@bod/core";
import { useMemo, useState } from "react";

import { lessonMatcher } from "../../../schedule/entities";
import { LessonTime } from "../../lessons/components/LessonTime";
import { substitutionLessonKey } from "../../lessons/model";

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
    return lessons
      .filter(lessonMatcher(search))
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
            <ItemTitle>
              <DateText value={day} />
            </ItemTitle>
            <SelectionList>
              {items.map((lesson) => (
                <PaneItem
                  key={substitutionLessonKey(lesson)}
                  title={lesson.subject_name}
                  disabled={disabled}
                  selected={active === substitutionLessonKey(lesson)}
                  onSelect={() => onSelect(lesson)}
                >
                  <LessonTime lesson={lesson} />
                </PaneItem>
              ))}
            </SelectionList>
          </section>
        )}
      </DayPages>
    </>
  );
}
