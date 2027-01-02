import type {
  ChangeRequestRead,
  LessonChangesCreate,
  ScheduleLesson,
} from "@bod/api-client/types.gen";
import type { TargetPeriod } from "../lessons/model";

import {
  Badge,
  Button,
  DateText,
  Dialog,
  ErrorState,
  FormActions,
  LoadingState,
  NavigationButton,
  Stack,
  Textarea,
  useDiscardChanges,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import {
  isPlanningAccessDenied,
  PlanningAccessDenied,
} from "../../workspace/components/PlanningAccessDenied";
import { usePlanningCommand } from "../../workspace/hooks/usePlanningCommand";
import { previewExpired, usePreviewExpiry } from "../../workspace/hooks/usePreviewExpiry";
import { substitutionApi } from "../api";
import { BlockCorrection } from "../lessons/components/BlockCorrection";
import { DirectChangeSummary } from "../lessons/components/DirectChangeSummary";
import { SubstitutionBlockers } from "../lessons/components/SubstitutionBlockers";
import { SubstitutionFindings } from "../lessons/components/SubstitutionFindings";
import { incompleteBlocks, remainingBlock } from "../lessons/model";
import { blockingReasons } from "../reasons";
import { requestLimits } from "../requests/api";
import {
  directPreviewMatches,
  requestPreviewChanges,
  requestPreviewMatches,
} from "../requests/comparison";
import { RequestComparison } from "../requests/components/RequestChangeSummary";
import { requestComparison } from "../requests/queries";

export function SubstitutionReview({
  changes,
  lessons,
  original = lessons,
  targetPeriod,
  onClose,
  onSaved,
  onEdit,
  request,
  onDecision,
  names = {},
}: {
  changes: LessonChangesCreate[];
  lessons: ScheduleLesson[];
  original?: ScheduleLesson[];
  targetPeriod?: TargetPeriod;
  onClose: () => void;
  onSaved: () => void;
  onEdit?: (additional?: ScheduleLesson[]) => Promise<void>;
  request?: ChangeRequestRead;
  onDecision?: (decision: "apply" | "reject", note: string, revision: string) => Promise<unknown>;
  names?: Record<string, Record<string, string>>;
}) {
  const { t } = useTranslation("timetable"),
    command = usePlanningCommand(),
    refresh = useWorkspaceRefresh();
  const [note, setNote] = useState("");
  const actionable = !request || request.status === "proposed";
  const decisionContext = useQuery(requestComparison(request));
  const comparison = decisionContext.data?.rows;
  const unsafe =
    !!request &&
    (!decisionContext.isSuccess ||
      decisionContext.fetchStatus !== "idle" ||
      !comparison ||
      comparison.some((row) => row.unexpected));
  const previewChanges = request ? requestPreviewChanges(changes) : changes;
  const preview = useQuery({
    queryKey: [...workspaceKey, "substitution-preview", previewChanges],
    queryFn: ({ signal }) =>
      substitutionApi.previewSubstitution({ body: { changes: previewChanges }, signal }),
    enabled: actionable,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const expired = usePreviewExpiry(preview.data);
  const edit = useMutation({
    mutationFn: async (additional: ScheduleLesson[]) => onEdit?.(additional),
  });
  const missing =
    !request && onEdit && preview.isSuccess && !preview.data.can_apply
      ? incompleteBlocks(preview.data, lessons, changes)
      : null;
  const remaining =
    !request && onEdit && preview.isSuccess && !preview.data.can_apply && !missing
      ? remainingBlock(preview.data, lessons, changes)
      : null;
  const additional = missing ?? remaining;
  const impacts = preview.data?.agenda_impacts ?? [];
  const blocked =
    preview.isSuccess && (!preview.data.can_apply || blockingReasons(preview.data).length > 0);
  const mismatch =
    !!request &&
    actionable &&
    !unsafe &&
    !!comparison &&
    preview.isSuccess &&
    preview.fetchStatus === "idle" &&
    !requestPreviewMatches(comparison, preview.data);
  const directMismatch =
    !request &&
    preview.isSuccess &&
    preview.fetchStatus === "idle" &&
    !blocked &&
    !directPreviewMatches(changes, original, preview.data, targetPeriod);
  const canApply =
    !directMismatch &&
    preview.isSuccess &&
    preview.fetchStatus === "idle" &&
    preview.data.can_apply &&
    !blocked &&
    !mismatch &&
    !unsafe;
  const save = useMutation({
    mutationFn: async (decision: "apply" | "reject") => {
      if (request && decision === "reject") {
        const context = decisionContext.data;
        if (
          !decisionContext.isSuccess ||
          decisionContext.fetchStatus !== "idle" ||
          !context?.allowed_decisions.includes("reject") ||
          !onDecision
        )
          throw new Error(t("daily.staleRequest"));
        return onDecision("reject", note, context.current_revision);
      }
      if (!preview.data || !canApply) throw new Error(t("commands.emptyPreview"));
      if (previewExpired(preview.data)) throw new Error(t("commands.expired"));
      if (request) {
        if (
          !onDecision ||
          !decisionContext.data?.allowed_decisions.includes("apply") ||
          decisionContext.data.stale ||
          request.revision !== preview.data.revision
        )
          throw new Error(t("daily.staleRequest"));
        return onDecision(decision, note, preview.data.revision);
      }
      return command("substitution-batch", preview.data.revision, { changes }, (body) =>
        substitutionApi.applySubstitution({ body }),
      );
    },
    onSuccess: async () => {
      await refresh();
      onSaved();
    },
  });
  // Two clicks may arrive before the mutation observer renders its pending state.
  const submitting = useRef(false);
  const submit = (decision: "apply" | "reject") => {
    if (submitting.current) return;
    submitting.current = true;
    save.mutate(decision, {
      onSettled: () => {
        submitting.current = false;
      },
    });
  };
  const stale = !!save.error && "reason" in save.error && save.error.reason === "stale_revision";
  const staleRequest =
    request?.status === "proposed" &&
    decisionContext.data?.request.status === "proposed" &&
    (stale ||
      decisionContext.data?.stale ||
      (!!preview.data && request.revision !== preview.data.revision));
  const busy = save.isPending || edit.isPending;
  const close = useDiscardChanges(!!note.trim() || !!onEdit, busy, onClose);
  const revise = !!onEdit && (stale || expired || (preview.isSuccess && !canApply));
  if ([save.error, preview.error, decisionContext.error, edit.error].some(isPlanningAccessDenied))
    return <PlanningAccessDenied onClose={onClose} />;
  return (
    <Dialog
      open
      title={t(request ? "daily.reviewRequest" : "commands.previewTitle")}
      description={request?.reason ?? t("commands.previewHint")}
      onClose={close}
      busy={busy}
      size="wide"
      initialFocus="title"
      contentKey={stale || staleRequest ? "stale" : expired ? "expired" : preview.status}
    >
      <Stack>
        {stale && !request && <p role="alert">{t("substitute.stale")}</p>}
        {directMismatch && !stale && <p role="alert">{t("commands.changed")}</p>}
        {expired && !stale && <p role="alert">{t("commands.expired")}</p>}
        {blocked && (
          <SubstitutionBlockers
            preview={preview.data}
            names={names}
            hasBlockCorrection={!!missing}
          />
        )}
        {additional && (
          <BlockCorrection
            missing={additional}
            consecutive={!!remaining}
            selectedCount={changes.length}
            disabled={busy || expired || stale || preview.fetchStatus !== "idle"}
            onAdd={() => edit.mutate(additional)}
          />
        )}
        {request && (
          <Stack>
            <div className="page-actions">
              <Badge
                kind="status"
                tone={
                  request.status === "proposed"
                    ? "warning"
                    : request.status === "applied"
                      ? "success"
                      : "neutral"
                }
              >
                {t(`substitute.${request.status}`)}
              </Badge>
              <DateText value={request.created_at} />
            </div>
            {request.decision_note && <p>{request.decision_note}</p>}
          </Stack>
        )}
        {request ? (
          decisionContext.isPending ? (
            <LoadingState />
          ) : decisionContext.isError ? (
            <ErrorState error={decisionContext.error} onRetry={decisionContext.refetch} />
          ) : (
            <RequestComparison rows={decisionContext.data.rows} impacts={impacts} />
          )
        ) : (
          <DirectChangeSummary
            changes={changes}
            lessons={lessons}
            names={names}
            impacts={impacts}
          />
        )}
        {!actionable ? null : preview.isPending ? (
          <LoadingState>{t("review.checking")}</LoadingState>
        ) : preview.isError ? (
          <ErrorState error={preview.error} onRetry={preview.refetch} />
        ) : (
          <>
            <p>
              {t("commands.people", {
                teachers: preview.data.affected_teacher_ids.length,
                students: preview.data.affected_student_ids.length,
              })}
            </p>
            <SubstitutionFindings preview={preview.data} />
            {!!preview.data.unsupported_rules?.length && <p>{t("substitute.unverified")}</p>}
          </>
        )}
        {request && actionable && (
          <Textarea
            label={t("substitute.note")}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={requestLimits.decision}
            disabled={save.isPending}
          />
        )}
        {mismatch && !staleRequest && <p role="alert">{t("requests.previewMismatch")}</p>}
        {staleRequest && <p role="status">{t("daily.staleRequest")}</p>}
        {save.isError && !stale && <ErrorState error={save.error} />}
        {edit.isError && <ErrorState error={edit.error} />}
        {actionable ? (
          <FormActions
            onCancel={close}
            dirty={!!note.trim() || !!onEdit}
            pending={busy}
            onBack={onEdit && !revise ? () => edit.mutate([]) : undefined}
            backLabel={t("substitute.edit")}
            disabled={
              !revise &&
              (!canApply ||
                expired ||
                preview.isFetching ||
                staleRequest ||
                (!!request &&
                  (!decisionContext.data?.allowed_decisions.includes("apply") ||
                    decisionContext.isFetching)))
            }
            status={
              request && (
                <Button
                  variant="secondary"
                  tone="danger"
                  disabled={
                    save.isPending ||
                    stale ||
                    !decisionContext.isSuccess ||
                    decisionContext.fetchStatus !== "idle" ||
                    !decisionContext.data?.allowed_decisions.includes("reject")
                  }
                  onClick={() => submit("reject")}
                >
                  {t("substitute.reject")}
                </Button>
              )
            }
            submitLabel={t(
              revise
                ? stale || directMismatch
                  ? "commands.reload"
                  : "substitute.edit"
                : request
                  ? "substitute.apply"
                  : "commands.apply",
            )}
            onSubmit={() => (revise ? edit.mutate([]) : submit("apply"))}
          />
        ) : (
          <div className="page-actions">
            <NavigationButton size="default" onClick={close}>
              {t("daily.closeRequest")}
            </NavigationButton>
          </div>
        )}
      </Stack>
    </Dialog>
  );
}
