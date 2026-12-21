import type { RoomImpactRequest } from "@bod/api-client";
import type { ApiError } from "@bod/core";
import type { ImpactConfirmation } from "../hooks/useRoomImpactReview";

import {
  Button,
  DateText,
  DateTimeRangePicker,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  RecordRow,
  useTranslation,
} from "@bod/core";

import { roomReason } from "../../i18n/availability";
import { useRoomImpactReview } from "../hooks/useRoomImpactReview";

export function RoomImpactReview({
  roomId,
  changes,
  pending,
  error,
  clearError,
  onBack,
  onClose,
  onConfirm,
}: {
  roomId: string;
  changes: RoomImpactRequest["changes"];
  pending: boolean;
  error: ApiError | null;
  clearError: () => void;
  onBack: () => void;
  onClose: () => void;
  onConfirm: (confirmation: ImpactConfirmation) => void;
}) {
  const { t } = useTranslation("rooms");
  const { query, range, valid, preview, changeRange, refresh, incomplete, stale, suggested } =
    useRoomImpactReview(roomId, changes, error, clearError);
  return (
    <div className="ui-stack">
      <p>{t("finder.impactHint")}</p>
      <DateTimeRangePicker required disabled={pending} value={range} onChange={changeRange} />
      {!valid ? (
        <p role="alert">{t("finder.impactPeriod")}</p>
      ) : stale || incomplete ? (
        <ErrorState
          message={t(incomplete ? "finder.incompleteImpact" : "finder.staleImpact")}
          action={
            stale || suggested ? (
              <Button type="button" onClick={refresh}>
                {t(suggested ? "finder.expandImpact" : "finder.refreshImpact")}
              </Button>
            ) : undefined
          }
        />
      ) : query.isPending || query.fetchStatus !== "idle" ? (
        <LoadingState />
      ) : query.isError || !query.data ? (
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
                  <span>
                    <DateText value={item.starts_at} includeTime />
                    {" – "}
                    <DateText value={item.ends_at} includeTime />
                  </span>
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
      {error != null && !stale && !incomplete && <ErrorState error={error} />}
      <FormActions
        dirty
        pending={pending}
        onCancel={onClose}
        onBack={onBack}
        submitLabel={t("finder.saveRoom")}
        disabled={!preview}
        onSubmit={() => {
          if (!preview) return;
          const { starts_at, ends_at, preview_revision } = preview;
          onConfirm({ starts_at, ends_at, preview_revision });
        }}
      />
    </div>
  );
}
