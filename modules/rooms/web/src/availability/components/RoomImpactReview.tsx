import type { RoomsPatch } from "@bod/api-client";

import {
  addDays,
  DateText,
  DateTimePicker,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  RecordRow,
  schoolInstant,
  today,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { roomReason } from "../../i18n/availability";
import { useRoomImpact } from "../api";
export function RoomImpactReview({
  roomId,
  changes,
  pending,
  error,
  onBack,
  onClose,
  onConfirm,
}: {
  roomId: string;
  changes: RoomsPatch;
  pending: boolean;
  error?: unknown;
  onBack: () => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [v, set] = useState({ starts: `${today()}T00:00`, ends: `${addDays(today(), 30)}T23:59` });
  let starts = "",
    ends = "";
  try {
    starts = schoolInstant(v.starts);
    ends = schoolInstant(v.ends);
  } catch {
    /* neuplny cas zatim nespousti kontrolu */
  }
  const valid =
    !!starts &&
    !!ends &&
    starts < ends &&
    Date.parse(ends) > Date.now() &&
    Date.parse(ends) - Date.parse(starts) <= 366 * 86400000;
  const query = useRoomImpact(roomId, valid ? { starts_at: starts, ends_at: ends, changes } : null);
  return (
    <div className="ui-stack">
      <p>{t("finder.impactHint")}</p>
      <div className="ui-form-grid">
        <DateTimePicker
          label={t("finder.starts")}
          value={v.starts}
          disabled={pending}
          required
          onChange={(starts) => set({ ...v, starts })}
        />
        <DateTimePicker
          label={t("finder.ends")}
          value={v.ends}
          disabled={pending}
          required
          onChange={(ends) => set({ ...v, ends })}
        />
      </div>
      {!valid ? (
        <p role="alert">{t("finder.impactPeriod")}</p>
      ) : query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <>
          {!query.data.impacts.length ? (
            <EmptyState title={t("finder.noImpact")} />
          ) : (
            <ul className="ui-plain-list">
              {query.data.impacts.map((item) => (
                <RecordRow
                  key={`${item.source}:${item.object_id}:${item.starts_at}`}
                  title={t(`finder.impact.${item.kind}`)}
                >
                  <DateText value={item.starts_at} includeTime />
                  {" – "}
                  <DateText value={item.ends_at} includeTime />
                  {item.student_count != null && (
                    <p>{t("finder.students", { count: item.student_count })}</p>
                  )}
                  <ul>
                    {item.reasons.map((reason) => (
                      <li key={reason}>{t(roomReason(reason))}</li>
                    ))}
                  </ul>
                </RecordRow>
              ))}
            </ul>
          )}
          <p>
            {t("finder.sources", {
              sources: query.data.sources_checked
                .map((source) =>
                  t(
                    source === "timetable" ? "finder.sourceTimetable" : "finder.sourceReservations",
                  ),
                )
                .join(", "),
            })}
          </p>
        </>
      )}
      {error != null && <ErrorState error={error} />}
      <FormActions
        dirty
        pending={pending}
        onCancel={onClose}
        onBack={onBack}
        submitLabel={t("finder.saveRoom")}
        disabled={!valid || !query.isSuccess || query.isFetching}
        onSubmit={onConfirm}
      />
    </div>
  );
}
