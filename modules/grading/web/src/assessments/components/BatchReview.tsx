import type { GradeRead, OutcomeRead } from "@bod/api-client";

import {
  BackButton,
  Button,
  DataTable,
  Dialog,
  DialogActions,
  ErrorState,
  LoadingState,
  request,
  Stack,
  useActionFeedback,
  useDomainCommand,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import {
  assessmentPath,
  type BatchPreview,
  type BatchRequest,
  batchBody,
  batchPaths,
} from "../api";

// Náhled může změnit pořadí řádků, musí ale odpovídat celé odesílané dávce.
function matchesBatch(batch: BatchRequest, preview: BatchPreview) {
  if ("entries" in batch) {
    if (!("entries" in preview) || batch.entries.length !== preview.entries.length) return false;
    const expected = new Map<string, string>();
    for (const item of batch.entries)
      expected.set(item.student_id, "value" in item ? item.value : item.status);
    return preview.entries.every((item) => {
      if ("value" in item !== (batch.kind === "grades")) return false;
      const value = "value" in item ? item.value : item.status;
      return expected.get(item.student_id) === value && expected.delete(item.student_id);
    });
  }
  const expected = new Set("gradeIds" in batch ? batch.gradeIds : batch.outcomeIds);
  if (batch.kind === "publish-grades")
    return (
      "grades" in preview &&
      preview.grades.length === expected.size &&
      preview.grades.every((item) => expected.delete(item.grade_id))
    );
  return (
    "outcomes" in preview &&
    preview.outcomes.length === expected.size &&
    preview.outcomes.every((item) => expected.delete(item.outcome_id))
  );
}

export function BatchReview({
  assessmentId,
  batch,
  names,
  grades,
  outcomes,
  onClose,
  onSaved,
}: {
  assessmentId: string;
  batch: BatchRequest;
  names: Record<string, string>;
  grades: GradeRead[];
  outcomes: OutcomeRead[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const notify = useActionFeedback();
  const { t } = useTranslation("grading");
  const paths = batchPaths[batch.kind];
  const body = batchBody(batch);
  const preview = useQuery({
    queryKey: ["grading", "assessment-batch-preview", assessmentId, batch],
    queryFn: ({ signal }) =>
      request<BatchPreview>("POST", `${assessmentPath}/${assessmentId}/${paths[0]}`, {
        signal,
        body,
      }),
    staleTime: 0,
  });
  const command = useDomainCommand("grading");
  const data = preview.data;
  const entries = data
    ? "entries" in data
      ? data.entries
      : "grades" in data
        ? data.grades
        : data.outcomes
    : [];
  const publication = batch.kind.startsWith("publish");
  const rows = entries.map((entry) => {
    if ("grade_id" in entry) {
      const grade = grades.find(
        (g) =>
          g.id === entry.grade_id &&
          g.revision === entry.revision &&
          g.student_id === entry.student_id,
      );
      return { entry, result: grade?.value, comment: grade?.comment, stale: !grade };
    }
    if ("outcome_id" in entry) {
      const outcome = outcomes.find(
        (o) =>
          o.id === entry.outcome_id &&
          o.revision === entry.revision &&
          o.student_id === entry.student_id,
      );
      return { entry, result: t(entry.status), comment: outcome?.note, stale: !outcome };
    }
    const input =
      "entries" in batch
        ? batch.entries.find((item) => item.student_id === entry.student_id)
        : undefined;
    return {
      entry,
      result: "value" in entry ? entry.value : t(entry.status),
      comment: input && ("value" in input ? input.comment : input.note),
      stale: false,
    };
  });
  const changed =
    !!data &&
    (data.assessment_id !== assessmentId ||
      !data.preview_revision ||
      !matchesBatch(batch, data) ||
      rows.some(
        (row) => row.stale || (data.confirmation_available && row.entry.conflicts.length > 0),
      ));
  return (
    <Dialog
      open
      showCancel
      size="wide"
      title={t("batchReview")}
      busy={command.isPending}
      onClose={onClose}
    >
      {preview.isPending ? (
        <LoadingState />
      ) : preview.isError ? (
        <ErrorState error={preview.error} onRetry={preview.refetch} />
      ) : (
        data && (
          <Stack>
            <p>{t("batchCount", { count: entries.length })}</p>
            {publication && <p>{t("batchPublicationHint")}</p>}
            <DataTable
              compact
              label={t("batchReview")}
              rows={rows}
              getKey={(row) => row.entry.student_id}
              columns={[
                {
                  key: "student",
                  label: t("student"),
                  render: (row) => (
                    <strong>{names[row.entry.student_id] ?? t("unknownPerson")}</strong>
                  ),
                },
                {
                  key: "result",
                  label: t("existingResult"),
                  render: (row) => (
                    <div className="grading-identity">
                      <strong>{row.result}</strong>
                      {row.comment && <span>{row.comment}</span>}
                    </div>
                  ),
                },
                {
                  key: "status",
                  label: t("status"),
                  render: ({ entry }) => (
                    <>
                      {"recipients" in entry ? (
                        <span>{t("batchRecipients", { count: entry.recipients.length })}</span>
                      ) : (
                        t("draft")
                      )}
                      {entry.conflicts.map((code) => (
                        <p key={code}>{t(code)}</p>
                      ))}
                    </>
                  ),
                },
              ]}
            />
            {changed && <p role="alert">{t("previewChanged")}</p>}
            {!data.confirmation_available && <p role="alert">{t("batchBlocked")}</p>}
            {command.isError && (
              <ErrorState error={command.error} onRetry={() => void preview.refetch()} />
            )}
            <DialogActions>
              <div className="form-actions">
                <BackButton disabled={command.isPending} onClick={onClose} label={t("batchBack")} />
                <Button
                  disabled={!data.confirmation_available || preview.isFetching || changed}
                  isLoading={command.isPending}
                  onClick={() => {
                    void command
                      .mutateAsync({
                        path: `${assessmentPath}/${assessmentId}/${paths[1]}`,
                        body: {
                          ...body,
                          expected_preview_revision: data.preview_revision,
                          ...(batch.kind === "outcomes" ? { reason: batch.reason } : {}),
                        },
                      })
                      .then(() => {
                        onSaved();
                        notify(publication ? "published" : "draft");
                      })
                      .catch(() => {});
                  }}
                >
                  {t(publication ? "publish" : "batchSave")}
                </Button>
              </div>
            </DialogActions>
          </Stack>
        )
      )}
    </Dialog>
  );
}
