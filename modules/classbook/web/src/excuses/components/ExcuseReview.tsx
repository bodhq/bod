import {
  Button,
  CancelButton,
  ChoiceGroup,
  ContentColumns,
  DetailSection,
  Dialog,
  DialogActions,
  ErrorState,
  LoadingState,
  Pagination,
  Textarea,
  useTranslation,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { useId, useRef, useState } from "react";

import { CloseNotice } from "../../notices/components/CloseNotice";
import { useExcuseReview } from "../hooks/useExcuseReview";
import { ExcuseHourList } from "./ExcuseHourList";
import { ExcuseSummary } from "./ExcuseSummary";

export function ExcuseReview({ id, onClose }: { id: string; onClose: () => void }) {
  const formId = useId();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const { t } = useTranslation("classbook");
  const model = useExcuseReview(id, onClose);
  const { query, selected, available, decide } = model;
  const [view, setView] = useState("pending");
  const [offset, setOffset] = useState(0);
  const currentView = model.uncertain ? "all" : available.length ? view : "all";
  const items = currentView === "pending" ? available : (query.data?.items ?? []);
  const selectable =
    available.length > 1 || (available.length === 1 && (model.invalid || selected.length !== 1));
  const pageSize = 10;
  const pageOffset = Math.min(
    offset,
    Math.max(0, Math.floor((items.length - 1) / pageSize) * pageSize),
  );
  const page = items.slice(pageOffset, pageOffset + pageSize);
  return (
    <Dialog
      open
      title={t("excuses.reviewTitle")}
      onClose={model.close}
      busy={decide.isPending}
      initialFocus="title"
      size="wide"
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
          <ContentColumns layout="paired">
            <div className="ui-stack" data-compact="true">
              <ExcuseSummary request={query.data} />
              {query.data.announced_to && (
                <CloseNotice
                  request={query.data}
                  disabled={model.dirty || model.locked}
                  onClosed={onClose}
                  onRefresh={() => {
                    void query.refetch();
                  }}
                />
              )}
              <DetailSection title={t("excuses.hours")}>
                {!model.uncertain &&
                  !!available.length &&
                  available.length < query.data.items.length && (
                    <ViewSwitcher
                      label={t("excuses.hourView")}
                      value={currentView}
                      onChange={(value) => {
                        setView(value);
                        setOffset(0);
                      }}
                      items={[
                        { id: "pending", title: t("excuses.pendingView") },
                        { id: "all", title: t("excuses.allHours") },
                      ]}
                    />
                  )}
                {selectable && (
                  <div className="excuse-actions">
                    <Button
                      variant="secondary"
                      disabled={model.locked || query.isFetching}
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
                  items={page}
                  status={query.data.status}
                  selected={selected}
                  onSelectionChange={selectable ? model.setSelected : undefined}
                  disabled={model.locked || query.isFetching}
                />
                {items.length > pageSize && (
                  <Pagination
                    offset={pageOffset}
                    count={page.length}
                    total={items.length}
                    pageSize={pageSize}
                    onChange={setOffset}
                  />
                )}
              </DetailSection>
            </div>
            <div className="ui-stack" data-compact="true">
              {!!available.length && (
                <DetailSection title={t("review.resolution")}>
                  <ChoiceGroup
                    label={t("review.resolution")}
                    value={model.decision}
                    onChange={(value) => {
                      model.setDecision(value);
                      if (value === "rejected")
                        requestAnimationFrame(() => noteRef.current?.focus());
                    }}
                    disabled={model.locked}
                    options={[
                      { value: "approved", label: t("excuses.approveDecision") },
                      { tone: "danger", value: "rejected", label: t("excuses.rejectDecision") },
                    ]}
                  />
                </DetailSection>
              )}
              {decide.isError && !model.uncertain && (
                <ErrorState
                  title={t("excuses.saveError")}
                  error={decide.error}
                  message={t("excuses.draftPreserved")}
                  action={
                    <Button variant="secondary" onClick={() => query.refetch()}>
                      {t("excuses.refresh")}
                    </Button>
                  }
                />
              )}
              {model.alreadyExcused && !model.locked && (
                <ErrorState
                  title={t("excuses.alreadyExcused")}
                  message={t("excuses.alreadyExcusedDescription")}
                />
              )}
              {selected.length > 100 && (
                <ErrorState
                  title={t("excuses.tooManyHours")}
                  message={t("excuses.tooManyHoursDescription")}
                />
              )}
              {model.invalid && selected.length <= 100 && !model.locked && (
                <ErrorState
                  title={t("excuses.selectionChanged")}
                  message={t("excuses.reviewSelectionChanged")}
                />
              )}
              {available.length ? (
                <DetailSection title={t("excuses.schoolNote")}>
                  <Textarea
                    ref={noteRef}
                    label={t(
                      model.decision === "rejected"
                        ? "excuses.rejectionReason"
                        : "excuses.optionalNote",
                    )}
                    description={t("excuses.visibleNote")}
                    rows={3}
                    value={model.note}
                    onChange={(event) => model.setNote(event.target.value)}
                    maxLength={10000}
                    required={model.decision === "rejected"}
                    disabled={model.locked}
                  />
                </DetailSection>
              ) : (
                <p role="status">
                  {t(
                    query.data.items.length
                      ? "excuses.noPendingHours"
                      : query.data.announced_to
                        ? "notice.noRecordedHours"
                        : "excuses.noAccessibleHours",
                  )}
                </p>
              )}
            </div>
          </ContentColumns>
        </form>
      )}
      {model.uncertain && <p role="alert">{t("excuseCommand.uncertainDecision")}</p>}
      <DialogActions>
        <div className="form-actions">
          {model.uncertain ? (
            <ValueText>
              {t("excuseCommand.originalHours", { count: decide.variables?.ids.length ?? 0 })}
            </ValueText>
          ) : (
            query.isSuccess &&
            selectable && (
              <ValueText>
                {t("excuses.selectedFromPending", {
                  count: model.chosen.length,
                  total: available.length,
                })}
              </ValueText>
            )
          )}
          <CancelButton
            dirty={model.dirty && !model.uncertain}
            disabled={decide.isPending}
            onClick={model.close}
          >
            {model.uncertain || !model.dirty ? t("copy.close") : undefined}
          </CancelButton>
          {(model.uncertain || (query.isSuccess && !!available.length)) && (
            <Button
              type="submit"
              form={formId}
              onClick={(event) => {
                if (model.uncertain) {
                  event.preventDefault();
                  model.submit();
                }
              }}
              tone={model.decision === "rejected" ? "danger" : undefined}
              isLoading={decide.isPending}
              disabled={
                !model.uncertain &&
                (!model.chosen.length ||
                  model.invalid ||
                  model.alreadyExcused ||
                  query.isFetching ||
                  (model.decision === "rejected" && !model.note.trim()))
              }
            >
              {t(
                model.uncertain
                  ? "excuseCommand.verify"
                  : model.decision === "rejected"
                    ? "excuses.reject"
                    : model.chosen.length === available.length
                      ? "excuses.approve"
                      : "excuses.approveSelected",
              )}
            </Button>
          )}
        </div>
      </DialogActions>
    </Dialog>
  );
}
