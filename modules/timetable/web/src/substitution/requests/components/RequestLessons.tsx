import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  DateText,
  DayPages,
  ItemTitle,
  NoResults,
  PaneItem,
  SelectionList,
  useTranslation,
} from "@bod/core";
import { type RefObject, useMemo } from "react";

import { lessonMatcher } from "../../../schedule/entities";
import { LessonTime } from "../../lessons/components/LessonTime";
import { substitutionLessonKey } from "../../lessons/model";

const startTime = (lesson: ScheduleLesson) => lesson.starts_at;

export function RequestLessons({
  lessons,
  search,
  searchRef,
  onClear,
  active,
  disabled,
  onSelect,
}: {
  lessons: ScheduleLesson[];
  search: string;
  searchRef: RefObject<HTMLInputElement | null>;
  onClear: () => void;
  active?: string;
  disabled: boolean;
  onSelect: (lesson: ScheduleLesson) => void;
}) {
  const { t } = useTranslation("timetable");
  const visible = useMemo(() => {
    return lessons
      .filter(lessonMatcher(search))
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  }, [lessons, search]);
  return (
    <>
      {!visible.length && (
        <NoResults
          title={t("requests.noMatch")}
          clearLabel={t("requests.clearSearch")}
          onClear={onClear}
          searchRef={searchRef}
        />
      )}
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
