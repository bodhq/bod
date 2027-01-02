import { zDecisionBatch } from "@bod/api-client/zod.gen";
import {
  Button,
  CancelButton,
  ChoiceGroup,
  DetailSection,
  Dialog,
  DialogActions,
  ErrorState,
  LoadingState,
  NavigationButton,
  PanelToolbar,
  Stack,
  Textarea,
  useTranslation,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { useId, useRef, useState } from "react";

import { LessonSelection } from "../../attendance/components/AttendanceDays";
import { lessonLimits, spansDays } from "../../attendance/lesson-selection";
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
  const currentView = model.uncertain ? "all" : available.length ? view : "all";
  const items = currentView === "pending" ? available : (query.data?.items ?? []);
  const selectable =
    available.length > 1 || (available.length === 1 && (model.invalid || selected.length !== 1));
  return (
    <Dialog
      open
      title={t("excuses.reviewTitle")}
      onClose={model.close}
      busy={decide.isPending}
      initialFocus="title"
      size="wide"
    >
      <Stack spacing="compact">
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
            <div className="review-grid">
              <Stack spacing="compact">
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
              </Stack>
              <div className="review-hours">
                {" "}
                <DetailSection title={t("excuses.hours")}>
                  {!model.uncertain &&
                    !!available.length &&
                    available.length < query.data.items.length && (
                      <ViewSwitcher
                        label={t("excuses.hourView")}
                        value={currentView}
                        onChange={setView}
                        items={[
                          { id: "pending", title: t("excuses.pendingView") },
                          { id: "all", title: t("excuses.allHours") },
                        ]}
                      />
                    )}
                  {selectable && (model.invalid || spansDays(available)) && (
                    <PanelToolbar compact>
                      {model.invalid ? (
                        <NavigationButton
                          size="default"
                          disabled={model.locked}
                          onClick={() => model.setSelected([])}
                        >
                          {t("excuses.clearHours")}
                        </NavigationButton>
                      ) : (
                        <LessonSelection
                          lessonLimit={lessonLimits.review}
                          ids={available.map((row) => row.item.attendance_record_id)}
                          onChange={model.setSelected}
                          selected={selected}
                          disabled={model.locked || query.isFetching}
                          label={t("excuses.restoreHours")}
                          clearLabel={t("excuses.clearHours")}
                        />
                      )}
                    </PanelToolbar>
                  )}
                  <ExcuseHourList
                    key={currentView}
                    items={items}
                    status={query.data.status}
                    selected={selected}
                    onSelectionChange={selectable ? model.setSelected : undefined}
                    disabled={model.locked || query.isFetching}
                  />
                </DetailSection>
              </div>
              <Stack spacing="compact">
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
                {selected.length > lessonLimits.review && (
                  <ErrorState
                    title={t("excuses.tooManyHours", { limit: lessonLimits.review })}
                    message={t("excuses.tooManyHoursDescription")}
                  />
                )}
                {model.invalid && selected.length <= lessonLimits.review && !model.locked && (
                  <ErrorState
                    title={t("excuses.selectionChanged")}
                    message={t("excuses.reviewSelectionChanged")}
                  />
                )}
                {available.length ? (
                  <Textarea
                    ref={noteRef}
                    label={t(
                      model.decision === "rejected"
                        ? "excuses.rejectionReason"
                        : "excuses.optionalNote",
                    )}
                    description={t("excuses.visibleNote")}
                    rows={2}
                    value={model.note}
                    onChange={(event) => model.setNote(event.target.value)}
                    maxLength={zDecisionBatch.shape.note.unwrap().unwrap().maxLength ?? undefined}
                    required={model.decision === "rejected"}
                    disabled={model.locked}
                  />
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
              </Stack>
            </div>
          </form>
        )}
        {model.uncertain && <p role="alert">{t("excuseCommand.uncertainDecision")}</p>}
      </Stack>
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
