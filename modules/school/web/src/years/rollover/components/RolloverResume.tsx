import type { ApiError } from "@bod/core";
import type { YearRolloverModel } from "../hooks/useYearRollover";

import {
  Button,
  DetailList,
  DetailSection,
  ErrorState,
  FormActions,
  LoadingState,
  NavigationButton,
  rowLabel,
  Stack,
} from "@bod/core";

import { canResumeAttempt } from "../recovery";

export function RolloverResume({ model: m }: { model: YearRolloverModel }) {
  const { t } = m;
  const state = m.savedState.data;
  const completed = state?.status === "completed" && !!state.result;
  const attempted = !!m.savedReference?.attempted;
  const blocked = !!(
    m.savedReference?.attempted &&
    !completed &&
    state &&
    !canResumeAttempt(state, m.savedReference)
  );
  const missing = (m.savedState.error as ApiError | null)?.status === 404;
  const loadError = m.savedState.error ?? m.dataError;
  return (
    <Stack>
      <DetailSection title={t(completed ? "rollover.savedCompleted" : "rollover.savedFound")}>
        {loadError ? (
          <ErrorState
            error={loadError}
            onRetry={() => {
              void m.savedState.refetch();
              m.reload();
            }}
          />
        ) : m.savedState.isPending || m.pendingData ? (
          <LoadingState>{t("rollover.loading")}</LoadingState>
        ) : (
          state && (
            <>
              <p>
                {t(
                  completed
                    ? "rollover.savedCompletedHint"
                    : attempted
                      ? "rollover.savedAttemptHint"
                      : "rollover.savedDraftHint",
                )}
              </p>
              <DetailList
                items={[
                  {
                    key: "source",
                    label: t("rollover.sourceYear"),
                    value: rowLabel(
                      m.sortedYears.find((row) => row.id === state.request.source_school_year_id) ??
                        {},
                    ),
                  },
                  {
                    key: "target",
                    label: t("rollover.targetYear"),
                    value: rowLabel(
                      m.sortedYears.find((row) => row.id === state.request.target_school_year_id) ??
                        {},
                    ),
                  },
                  { key: "students", label: t("rollover.students"), value: state.total_students },
                ]}
              />
            </>
          )
        )}
        {missing && <p role="status">{t("rollover.missingSavedHint")}</p>}
        {(!attempted || missing) && !completed && (
          <NavigationButton
            size="default"
            aria-label={t(missing ? "rollover.forgetMissing" : "rollover.startFresh")}
            disabled={m.pending || m.savedState.isFetching}
            onClick={m.forgetSaved}
          >
            {t(missing ? "rollover.forgetMissing" : "rollover.startFresh")}
          </NavigationButton>
        )}
        {attempted && !completed && (
          <Button
            variant="secondary"
            aria-label={t("rollover.verifyResult")}
            disabled={m.pending || m.savedState.isFetching}
            onClick={() => m.savedState.refetch()}
          >
            {t("rollover.verifyResult")}
          </Button>
        )}
      </DetailSection>
      {m.resumeSaved.error && <ErrorState error={m.resumeSaved.error} />}
      {blocked && <ErrorState message={t("rollover.savedAttemptUnavailable")} />}
      <FormActions
        onCancel={m.close}
        cancelLabel={t("rollover.closeUnverified")}
        pending={m.pending}
        submitLabel={t(
          completed
            ? "rollover.openSavedResult"
            : attempted
              ? "rollover.completeOriginal"
              : "rollover.restoreDraft",
        )}
        disabled={
          !state ||
          !!m.savedState.error ||
          m.savedState.isFetching ||
          m.pendingData ||
          !!m.dataError ||
          blocked
        }
        onSubmit={() => m.resumeSaved.mutate()}
      />
    </Stack>
  );
}
