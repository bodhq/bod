import type { useAccessBatch } from "../hooks/useAccessBatch";

import { Checkbox, ErrorState, useTranslation } from "@bod/core";

// pro kontrolu rozsahu pristupu, prava over i pri potvrzeni.
export function AccessReview({ batch }: { batch: ReturnType<typeof useAccessBatch> }) {
  const { t } = useTranslation("communication");
  return (
    <>
      {!!batch.history && (
        <Checkbox
          label={t("teamHistoryFor", { count: batch.history })}
          checked={batch.fullHistory}
          disabled={batch.pending}
          onChange={(event) => batch.allowHistory(event.target.checked)}
        />
      )}
      {batch.error ? (
        <ErrorState error={batch.error} onRetry={batch.refresh} />
      ) : batch.blocker ? (
        <p role="alert">
          {t(
            batch.blocker === "communication_member_limit"
              ? "accessLimit"
              : batch.blocker === "communication_member_unavailable"
                ? "accessUnavailable"
                : "accessChanged",
          )}
        </p>
      ) : batch.count === 0 ? (
        <p role="status">{t("accessNoChange")}</p>
      ) : null}
    </>
  );
}
