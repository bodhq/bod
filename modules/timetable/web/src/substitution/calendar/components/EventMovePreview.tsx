import type { EventMovePlan } from "@bod/api-client";

import { ErrorState, LoadingState, request, Stack, useTranslation } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

export function EventMovePreview({
  eventId,
  occurrenceId,
  starts_at,
  ends_at,
}: {
  eventId: string;
  occurrenceId?: string;
  starts_at: string;
  ends_at: string;
}) {
  const { t } = useTranslation("timetable");
  const signature = JSON.stringify([eventId, occurrenceId, starts_at, ends_at]);
  const [ready, setReady] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(signature), 300);
    return () => window.clearTimeout(timer);
  }, [signature]);
  const plan = useQuery({
    enabled: ready === signature,
    queryKey: ["timetable", "event-move", signature],
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) =>
      request<EventMovePlan>("POST", `/api/v1/timetable/calendar-events/${eventId}/move-preview`, {
        signal,
        body: { occurrence_id: occurrenceId, starts_at, ends_at },
      }),
  });
  if (ready !== signature || plan.isPending) return <LoadingState layout="inline" />;
  if (plan.isError) return <ErrorState error={plan.error} onRetry={plan.refetch} />;
  const data = plan.data;
  return (
    <Stack>
      <strong>{t("movePreview")}</strong>
      {data.teaching ? (
        <span>{t("moveLessons", { total: data.teaching.total })}</span>
      ) : (
        <span>{t("moveNoTeaching")}</span>
      )}
      {data.teaching?.timetable_coverage === "incomplete" && <span>{t("movePartial")}</span>}
      {data.timetable_decision === "blocked" && <strong role="alert">{t("moveBlocked")}</strong>}
      {data.reservation_decision === "permission_required" ? (
        <span>{t("moveNoRooms")}</span>
      ) : (
        data.reservation_decision !== "disabled" && (
          <span>{t("moveReservations", { total: data.reservation_moves.length })}</span>
        )
      )}
      {(data.reservation_decision === "conflict" ||
        data.reservation_moves.some((row) => !row.can_move)) && (
        <strong role="alert">{t("moveConflict")}</strong>
      )}
    </Stack>
  );
}
