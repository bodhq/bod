import {
  addDays,
  ErrorState,
  formatLocale,
  NavigationButton,
  schoolDay,
  timeLabel,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";

import { type BoardLesson, isCancelled } from "../board-lesson";
import { belongs } from "../entities";
import { scheduleQueries } from "../queries";

function nextLesson(lessons: readonly BoardLesson[], after: string, scope: string) {
  let first: BoardLesson | undefined;
  for (const lesson of lessons) {
    if (isCancelled(lesson) || !belongs(lesson, scope) || schoolDay(lesson.starts_at) <= after)
      continue;
    if (!first || Date.parse(lesson.starts_at) < Date.parse(first.starts_at)) first = lesson;
  }
  return first;
}

export function NextTeachingDay({
  day,
  nextWeek,
  visible,
  student,
  scope,
  onChoose,
}: {
  day: string;
  nextWeek: string;
  visible: BoardLesson[];
  student: string;
  scope: string;
  onChoose: (date: string) => void;
}) {
  const { t, i18n } = useTranslation("timetable");
  const current = nextLesson(visible, day, scope);
  const options = { enabled: !current && navigator.onLine, staleTime: 30000, retry: false };
  const end = addDays(nextWeek, 7);
  const following = useQuery({
    ...scheduleQueries.week(nextWeek, end, student, true),
    ...options,
  });
  const extras = useQuery({
    ...scheduleQueries.extras(nextWeek, end, student),
    ...options,
  });
  if (!current && (following.isError || extras.isError)) {
    return (
      <ErrorState
        title={t("board.nextError")}
        onRetry={() =>
          Promise.all([
            following.isError && following.refetch(),
            extras.isError && extras.refetch(),
          ])
        }
      />
    );
  }
  if (
    !current &&
    scope.startsWith("class:") &&
    extras.data?.some((row) => row.status === "published")
  ) {
    return <p>{t("board.classExtras")}</p>;
  }
  const first =
    current ??
    (following.isSuccess && extras.isSuccess
      ? nextLesson([...following.data, ...extras.data], day, scope)
      : undefined);
  if (!first) return null;
  const date = schoolDay(first.starts_at);
  const label = new Intl.DateTimeFormat(formatLocale(i18n.language), {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "numeric",
  }).format(new Date(date));
  return (
    <NavigationButton className="schedule-next-day" size="default" onClick={() => onChoose(date)}>
      <span>
        <span>{t("board.nextTeachingDay")}</span>
        <strong>
          {t("board.nextStart", {
            date: label[0]?.toLocaleUpperCase(i18n.language) + label.slice(1),
            time: timeLabel(first.starts_at),
          })}
        </strong>
      </span>
      <ArrowRight size={16} aria-hidden="true" />
    </NavigationButton>
  );
}
