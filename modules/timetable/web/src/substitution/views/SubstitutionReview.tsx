import type {
  ChangeRequestRead,
  LessonChangesCreate,
  ScheduleLesson,
} from "@bod/api-client/types.gen";

import {
  Badge,
  Button,
  DateBadge,
  DateText,
  Dialog,
  ErrorState,
  FormActions,
  LoadingState,
  NavigationButton,
  RecordRow,
  Textarea,
  timeLabel,
  useDiscardChanges,
  useRecordCatalog,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { periodTime } from "../../grid/periods";
import {
  isPlanningAccessDenied,
  PlanningAccessDenied,
} from "../../workspace/components/PlanningAccessDenied";
import { usePlanningCommand } from "../../workspace/hooks/usePlanningCommand";
import { usePlanningData } from "../../workspace/hooks/usePlanningData";
import { substitutionApi } from "../api";
import { LessonImpacts } from "../lessons/components/LessonImpacts";
import { SubstitutionFindings } from "../lessons/components/SubstitutionFindings";
import { requestApi } from "../requests/api";

export function SubstitutionReview({
  changes,
  lessons,
  onClose,
  onSaved,
  onEdit,
  request,
  onDecision,
  names = {},
}: {
  changes: LessonChangesCreate[];
  lessons: ScheduleLesson[];
  onClose: () => void;
  onSaved: () => void;
  onEdit?: () => Promise<void>;
  request?: ChangeRequestRead;
  onDecision?: (decision: "apply" | "reject", note: string, revision: string) => Promise<unknown>;
  names?: Record<string, Record<string, string>>;
}) {
  const { t } = useTranslation("timetable"),
    command = usePlanningCommand(),
    refresh = useWorkspaceRefresh(),
    { getResource } = useRecordCatalog(),
    planning = usePlanningData({
      collections: ["rooms", "subjects", "teaching_groups", "time_slots"],
    });
  const recordName = (collection: string, id: unknown) => {
    const known = names[collection]?.[String(id)];
    if (known) return known;
    const row = planning.rows(collection).find((item) => item.id === id);
    if (!row) return undefined;
    const label =
      row.display_name ??
      row.code ??
      row.name ??
      [row.first_name, row.last_name].filter(Boolean).join(" ");
    return label ? String(label) : undefined;
  };
  const [note, setNote] = useState("");
  const actionable = !request || request.status === "proposed";
  const decisionContext = useQuery({
    queryKey: [...workspaceKey, "substitution-request-context", request?.id],
    queryFn: ({ signal }) => requestApi.requestContext(request?.id ?? "", signal),
    enabled: !!request && actionable,
    staleTime: 0,
  });
  const preview = useQuery({
    queryKey: [...workspaceKey, "substitution-preview", changes],
    queryFn: ({ signal }) => substitutionApi.previewSubstitution({ body: { changes }, signal }),
    enabled: actionable,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const [expired, setExpired] = useState(false);
  const expiresAt = preview.data?.expires_at;
  useEffect(() => {
    setExpired(false);
    if (!expiresAt) return;
    const timer = window.setTimeout(
      () => setExpired(true),
      Math.max(0, Date.parse(expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt]);
  const edit = useMutation({ mutationFn: async () => onEdit?.() });
  const impacts = preview.data?.agenda_impacts ?? [];
  const blocked = impacts.some((item) => item.blocking);
  const canApply = preview.isSuccess && preview.data.can_apply && !blocked;
  const save = useMutation({
    mutationFn: async (decision: "apply" | "reject") => {
      if (request && decision === "reject") {
        const context = decisionContext.data;
        if (!context?.allowed_decisions.includes("reject") || !onDecision)
          throw new Error(t("daily.staleRequest"));
        return onDecision("reject", note, context.current_revision);
      }
      if (!preview.data || !canApply) throw new Error(t("commands.emptyPreview"));
      if (Date.parse(preview.data.expires_at) <= Date.now()) throw new Error(t("commands.expired"));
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
  const stale = !!save.error && "reason" in save.error && save.error.reason === "stale_revision";
  const staleRequest =
    !!request &&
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
    >
      <div className="ui-stack">
        {stale && !request && <p role="alert">{t("substitute.stale")}</p>}
        {expired && !stale && <p role="alert">{t("commands.expired")}</p>}
        {blocked && <p role="alert">{t("substitute.blocked")}</p>}
        {request && (
          <div className="ui-stack">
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
              <DateBadge value={request.created_at} />
            </div>
            {request.decision_note && <p>{request.decision_note}</p>}
          </div>
        )}
        <ul className="ui-plain-list">
          {changes.map((change) => {
            const current = lessons.find(
              (row) => row.lesson_occurrence_id === change.lesson_occurrence_id,
            );
            const lesson =
              current ??
              request?.original_lessons.find(
                (row) => row.lesson_occurrence_id === change.lesson_occurrence_id,
              );
            const startsAt = typeof lesson?.starts_at === "string" ? lesson.starts_at : undefined;
            return (
              <RecordRow
                key={change.lesson_occurrence_id}
                title={String(
                  lesson?.subject_name ??
                    recordName("subjects", lesson?.subject_id) ??
                    t("substitute.lesson"),
                )}
                metadata={
                  <Badge
                    kind="status"
                    tone={change.change_type === "cancelled" ? "warning" : "info"}
                  >
                    {t(change.change_type === "cancelled" ? "detail.cancelled" : "detail.modified")}
                  </Badge>
                }
              >
                {(lesson?.group_name || recordName("teaching_groups", lesson?.group_id)) && (
                  <p>
                    {String(lesson?.group_name ?? recordName("teaching_groups", lesson?.group_id))}
                  </p>
                )}
                {startsAt && (
                  <p>
                    <DateText value={startsAt} />
                    {", "}
                    {timeLabel(startsAt)}
                    {current && (
                      <>
                        {"–"}
                        {timeLabel(current.ends_at)}
                      </>
                    )}
                  </p>
                )}
                {current && (
                  <p>
                    {[current.teacher_name, current.room_code ?? current.room_name]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                )}
                <LessonImpacts
                  impacts={impacts.filter(
                    (item) => item.occurrence_id === change.lesson_occurrence_id,
                  )}
                />
                <ul>
                  {getResource("lesson_changes")
                    .fields.filter(
                      (field) =>
                        field.name !== "lesson_occurrence_id" &&
                        field.name !== "change_type" &&
                        field.name !== "room_changed" &&
                        (change[field.name as keyof LessonChangesCreate] != null ||
                          (field.name === "replacement_room_id" && change.room_changed)),
                    )
                    .map((field) => {
                      const value = change[field.name as keyof LessonChangesCreate];
                      const target = planning
                        .rows(
                          field.name === "replacement_teacher_id"
                            ? "users"
                            : field.name === "replacement_time_slot_id"
                              ? "time_slots"
                              : "rooms",
                        )
                        .find((row) => row.id === value);
                      return (
                        <li key={field.name}>
                          {field.label}
                          {": "}
                          {field.name === "replacement_date" && typeof value === "string" ? (
                            <DateText value={value} />
                          ) : field.name === "replacement_room_id" && value == null ? (
                            t("daily.roomRemoved")
                          ) : target && field.name === "replacement_time_slot_id" ? (
                            t("daily.slotTime", periodTime(target))
                          ) : field.name.endsWith("_id") ? (
                            (recordName(
                              field.name === "replacement_teacher_id"
                                ? "users"
                                : field.name === "replacement_time_slot_id"
                                  ? "time_slots"
                                  : "rooms",
                              value,
                            ) ?? t("daily.unavailableName"))
                          ) : typeof value === "boolean" ? (
                            t(value ? "review.ready" : "review.notReady")
                          ) : (
                            String(value)
                          )}
                        </li>
                      );
                    })}
                </ul>
              </RecordRow>
            );
          })}
        </ul>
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
            maxLength={10000}
            disabled={save.isPending}
          />
        )}
        {staleRequest && <p role="status">{t("daily.staleRequest")}</p>}
        {decisionContext.isError && (
          <ErrorState error={decisionContext.error} onRetry={decisionContext.refetch} />
        )}
        {save.isError && !stale && <ErrorState error={save.error} />}
        {edit.isError && <ErrorState error={edit.error} />}
        {actionable ? (
          <FormActions
            onCancel={close}
            dirty={!!note.trim() || !!onEdit}
            pending={busy}
            onBack={onEdit && !revise ? () => edit.mutate() : undefined}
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
                    decisionContext.isFetching ||
                    !decisionContext.data?.allowed_decisions.includes("reject")
                  }
                  onClick={() => save.mutate("reject")}
                >
                  {t("substitute.reject")}
                </Button>
              )
            }
            submitLabel={t(
              revise
                ? stale
                  ? "commands.reload"
                  : "substitute.edit"
                : request
                  ? "substitute.apply"
                  : "commands.apply",
            )}
            onSubmit={() => (revise ? edit.mutate() : save.mutate("apply"))}
          />
        ) : (
          <div className="page-actions">
            <NavigationButton size="default" onClick={close}>
              {t("daily.closeRequest")}
            </NavigationButton>
          </div>
        )}
      </div>
    </Dialog>
  );
}
