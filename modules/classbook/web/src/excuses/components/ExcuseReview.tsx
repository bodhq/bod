import {
  Button,
  Dialog,
  DialogActions,
  DisclosureSummary,
  ErrorState,
  LoadingState,
  Textarea,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useId } from "react";

import { useExcuseReview } from "../hooks/useExcuseReview";
import { ExcuseHourList } from "./ExcuseHourList";
import { ExcuseSummary } from "./ExcuseSummary";

export function ExcuseReview({ id, onClose }: { id: string; onClose: () => void }) {
  const formId = useId();
  const { t } = useTranslation("classbook");
  const model = useExcuseReview(id, onClose);
  const { query, selected, available, decide } = model;
  return (
    <Dialog
      open
      title={t("excuses.reviewTitle")}
      onClose={model.close}
      busy={decide.isPending}
      initialFocus="title"
      showCancel
    >
      {query.isPending ? (
        <LoadingState layout="detail" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <form
          id={formId}
          className="ui-stack"
          onSubmit={(event) => {
            event.preventDefault();
            model.submit();
          }}
        >
          <ExcuseSummary request={query.data}>
            {available.length > 0 && (
              <ValueText>{t("excuses.hourCount", { count: model.chosen.length })}</ValueText>
            )}
          </ExcuseSummary>
          <details className="classbook-help">
            <DisclosureSummary tabIndex={0}>{t("excuses.adjustHours")}</DisclosureSummary>
            {available.length > 0 && (
              <div className="excuse-actions">
                <Button
                  variant="secondary"
                  disabled={decide.isPending || query.isFetching}
                  onClick={() =>
                    model.setSelected(available.map((item) => item.item.attendance_record_id))
                  }
                >
                  {t("excuses.restoreHours")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={decide.isPending || !selected.length}
                  onClick={() => model.setSelected([])}
                >
                  {t("excuses.clearHours")}
                </Button>
              </div>
            )}
            <ExcuseHourList
              items={query.data.items}
              status={query.data.status}
              selected={selected}
              onSelectionChange={available.length ? model.setSelected : undefined}
              disabled={decide.isPending || query.isFetching}
            />
          </details>
          {decide.isError && (
            <ErrorState
              title={t("excuses.saveError")}
              message={t("excuses.draftPreserved")}
              action={
                <Button variant="secondary" onClick={() => query.refetch()}>
                  {t("excuses.refresh")}
                </Button>
              }
            />
          )}
          {model.alreadyExcused && !decide.isPending && (
            <ErrorState
              title={t("excuses.alreadyExcused")}
              message={t("excuses.alreadyExcusedDescription")}
            />
          )}
          {model.invalid && !decide.isPending && (
            <ErrorState
              title={t("excuses.selectionChanged")}
              message={t("excuses.reviewSelectionChanged")}
            />
          )}
          {available.length > 0 ? (
            <>
              {model.decision === "rejected" ? (
                <Textarea
                  label={t("excuses.rejectionReason")}
                  description={t("excuses.visibleNote")}
                  value={model.note}
                  onChange={(event) => model.setNote(event.target.value)}
                  maxLength={10000}
                  required
                  disabled={decide.isPending}
                />
              ) : (
                <details className="classbook-help" open={model.note.trim() ? true : undefined}>
                  <DisclosureSummary tabIndex={0}>{t("excuses.addNote")}</DisclosureSummary>
                  <Textarea
                    label={t("excuses.optionalNote")}
                    description={t("excuses.visibleNote")}
                    value={model.note}
                    onChange={(event) => model.setNote(event.target.value)}
                    maxLength={10000}
                    disabled={decide.isPending}
                  />
                </details>
              )}
              <DialogActions>
                <div className="form-actions">
                  <Button
                    variant="secondary"
                    tone={model.decision === "approved" ? "danger" : undefined}
                    disabled={decide.isPending}
                    onClick={() =>
                      model.setDecision(model.decision === "approved" ? "rejected" : "approved")
                    }
                  >
                    {t(
                      model.decision === "approved"
                        ? "excuses.startReject"
                        : "excuses.backToApproval",
                    )}
                  </Button>
                  <Button
                    type="submit"
                    form={formId}
                    tone={model.decision === "approved" ? "success" : "danger"}
                    isLoading={decide.isPending}
                    disabled={
                      !model.chosen.length ||
                      model.invalid ||
                      model.alreadyExcused ||
                      query.isFetching ||
                      (model.decision === "rejected" && !model.note.trim())
                    }
                  >
                    {t(
                      model.decision === "rejected"
                        ? "excuses.reject"
                        : model.chosen.length === available.length
                          ? "excuses.approve"
                          : "excuses.approveSelected",
                    )}
                  </Button>
                </div>
              </DialogActions>
            </>
          ) : (
            <p role="status">{t("excuses.noPendingHours")}</p>
          )}
        </form>
      )}
    </Dialog>
  );
}
