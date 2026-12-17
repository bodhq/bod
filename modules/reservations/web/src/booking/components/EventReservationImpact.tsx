import {
  DateText,
  DetailSection,
  ErrorState,
  LoadingState,
  RecordRow,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { type BookingWindow, bookingQueries } from "../api";

export function EventReservationImpact({ id, ...interval }: BookingWindow & { id: string }) {
  const { t } = useTranslation("reservations");
  const query = useQuery(bookingQueries.eventImpact(id, interval));
  const resources = useQuery({ ...bookingQueries.resources(), enabled: !!query.data?.length });
  const names = new Map(resources.data?.map((row) => [row.id, row.name]));
  return (
    <DetailSection title={t("eventImpact.title")}>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.isPending ? (
        <LoadingState layout="inline" />
      ) : !query.data.length ? (
        <p>{t("eventImpact.empty")}</p>
      ) : (
        <>
          <p>{t("eventImpact.help")}</p>
          <ul className="ui-plain-list">
            {query.data.map((row) => (
              <RecordRow
                key={row.reservation_id}
                title={names.get(row.resource_id) ?? t("eventImpact.resource")}
              >
                <div className="ui-stack" data-compact="true">
                  <DateText label={t("eventImpact.from")} value={row.proposed_start} includeTime />
                  <DateText label={t("eventImpact.to")} value={row.proposed_end} includeTime />
                  <ValueText
                    tone={!row.can_move ? "danger" : !row.verified ? "warning" : "success"}
                  >
                    {t(
                      !row.can_move
                        ? "eventImpact.blocked"
                        : !row.verified
                          ? "eventImpact.unknown"
                          : "eventImpact.ok",
                      { count: row.available_quantity },
                    )}
                  </ValueText>
                </div>
              </RecordRow>
            ))}
          </ul>
        </>
      )}
    </DetailSection>
  );
}
