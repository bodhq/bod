import type { AgendaImpact, ChangeRequestRead, RequestLessonView } from "@bod/api-client";
import type { compareRequest } from "../comparison";

import { DateText, ErrorState, LoadingState, timeLabel, useTranslation } from "@bod/core";

import { LessonImpacts } from "../../lessons/components/LessonImpacts";
import { useRequestSummary } from "../hooks/useRequestSummary";

function RequestSlot({ label, lesson }: { label: string; lesson: RequestLessonView }) {
  const { t } = useTranslation("timetable");
  return (
    <div>
      <strong>{label}</strong>
      <p>
        <DateText value={lesson.starts_at} />
        {", "}
        {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
      </p>
      <p>
        {lesson.teacher_name}
        {", "}
        {lesson.room_name ?? t(lesson.room_id ? "daily.unavailableName" : "requests.noRoom")}
      </p>
    </div>
  );
}

// pro porovnani puvodniho a navrzeneho stavu, zachovej oba terminy.
export function RequestComparison({
  rows,
  impacts = [],
}: {
  rows: ReturnType<typeof compareRequest>;
  impacts?: AgendaImpact[];
}) {
  const { t } = useTranslation("timetable");
  if (!rows) return <ErrorState title={t("requests.incomplete")} />;
  return (
    <ul className="ui-plain-list">
      {rows.map(({ current, proposed, unexpected, note }) => (
        <li key={current.lesson_occurrence_id} className="ui-stack" data-compact="true">
          <strong>
            {current.subject_name}
            {", "}
            {current.group_name}
          </strong>
          <RequestSlot label={t("requests.before")} lesson={current} />
          {proposed ? (
            <RequestSlot label={t("requests.after")} lesson={proposed} />
          ) : (
            <p>{t("requests.cancelLesson")}</p>
          )}
          {note && <p>{note}</p>}
          {unexpected && <ErrorState title={t("requests.unexpectedAssignment")} />}
          <LessonImpacts
            impacts={impacts.filter((item) => item.occurrence_id === current.lesson_occurrence_id)}
          />
        </li>
      ))}
    </ul>
  );
}

// pro shrnuti pozadovane zmeny, pro uplne srovnani pouzij RequestComparison.
export function RequestChangeSummary({ request }: { request: ChangeRequestRead }) {
  const { context, anchor } = useRequestSummary(request);
  if (context.isPending)
    return (
      <div ref={anchor}>
        <LoadingState layout="inline" />
      </div>
    );
  if (context.isError) return <ErrorState error={context.error} onRetry={context.refetch} />;
  return <RequestComparison rows={context.data.rows} />;
}
