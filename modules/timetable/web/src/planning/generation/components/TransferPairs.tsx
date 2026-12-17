import type { GenerationPreview } from "@bod/api-client/types.gen";
import type { ComponentType } from "react";
import type { transferPairs } from "../review";

import {
  ContentColumns,
  NavigationButton,
  Pagination,
  RecordRow,
  useExtension,
  useTranslation,
} from "@bod/core";
import { ChevronRight } from "lucide-react";

import { weekdays } from "../../../grid/names";

type Pair = NonNullable<ReturnType<typeof transferPairs>>[number];

function clockSeconds(time: string) {
  const [hours = 0, minutes = 0, seconds = 0] = time.split(":").map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

export function TransferPairs({
  pairs,
  weeks,
  offset,
  setOffset,
  locate,
}: {
  pairs: Pair[];
  weeks: GenerationPreview["after"]["cycle_weeks"];
  offset: number;
  setOffset: (offset: number) => void;
  locate: (id: string, origin: string) => void;
}) {
  const { t, i18n } = useTranslation("timetable");
  const TransferLink =
    useExtension<ComponentType<{ from: string; to: string }>>("rooms.transfer-link");
  const list = new Intl.ListFormat(i18n.resolvedLanguage);
  const days = weekdays();
  const page = pairs.slice(offset, offset + 8);
  const room = (lesson: Pair["from"]) =>
    lesson.entry.room_code || lesson.entry.room_name || t("studio.room");
  return (
    <>
      <p>{t("generator.transferOrder")}</p>
      <ul className="ui-plain-list">
        {page.map(({ from, to, students, teachers }) => {
          const weekday = days[from.entry.day_of_week - 1] ?? "";
          const day = weekday.slice(0, 1).toLocaleUpperCase() + weekday.slice(1);
          const week = weeks.find((w) => w.id === from.entry.cycle_week_id);
          const route = from.entry.id + to.entry.id;
          const gap = clockSeconds(to.slot.start_time) - clockSeconds(from.slot.end_time);
          const people = [
            ...(students.size ? [t("generator.transferStudents", { count: students.size })] : []),
            ...(teachers.size ? [t("generator.transferTeachers", { count: teachers.size })] : []),
          ];
          return (
            <RecordRow
              key={route}
              title={t("generator.transferRoute", {
                day: weeks.length > 1 && week ? [week.code, day].join(" ") : day,
                before: room(from),
                after: room(to),
              })}
            >
              <div className="ui-inline-summary">
                <strong>
                  {gap < 0
                    ? t("generator.transferOverlap")
                    : t("generator.transferGap", { minutes: Math.floor(gap / 60) })}
                </strong>
                {!!people.length && <span>{list.format(people)}</span>}
                {TransferLink && from.entry.room_id && to.entry.room_id && (
                  <TransferLink from={from.entry.room_id} to={to.entry.room_id} />
                )}
              </div>
              <ContentColumns layout="paired">
                {[from, to].map((lesson) => {
                  const { assignment, slot, entry } = lesson;
                  const origin = route + entry.id;
                  const subject = t("analysis.source", {
                    group: assignment.group_name,
                    subject: assignment.subject_name,
                  });
                  const details = t("generator.transferLesson", {
                    room: room(lesson),
                    teacher: assignment.teacher_name,
                    time: t("review.timeRange", {
                      from: slot.start_time.slice(0, 5),
                      to: slot.end_time.slice(0, 5),
                    }),
                  });
                  return (
                    <NavigationButton
                      key={entry.id}
                      size="default"
                      data-preview-origin={origin}
                      aria-label={t("generator.openTransferLesson", { subject, details })}
                      onClick={() => locate(entry.id, origin)}
                    >
                      <span className="ui-stack gap-1 flex-1 text-start">
                        <span>{subject}</span>
                        <span className="text-sm font-normal">{details}</span>
                      </span>
                      <ChevronRight aria-hidden="true" />
                    </NavigationButton>
                  );
                })}
              </ContentColumns>
            </RecordRow>
          );
        })}
      </ul>
      <Pagination
        offset={offset}
        count={page.length}
        total={pairs.length}
        pageSize={8}
        onChange={setOffset}
      />
    </>
  );
}
