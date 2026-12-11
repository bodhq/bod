import {
  Button,
  DetailSection,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  request,
  useDomainCommand,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { assessmentPath, type BatchPreview, type BatchRequest, batchBody, batchPaths } from "./api";

export function BatchReview({
  assessmentId,
  batch,
  names,
  onClose,
  onSaved,
}: {
  assessmentId: string;
  batch: BatchRequest;
  names: Record<string, string>;
  onClose: () => void;
  onSaved: () => void;
}) {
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
  return (
    <Panel>
      <PanelHeader title={t("batchReview")} />
      {preview.isPending ? (
        <LoadingState />
      ) : preview.isError ? (
        <ErrorState error={preview.error} onRetry={preview.refetch} />
      ) : (
        data && (
          <div className="ui-stack">
            <p>{t("batchCount", { count: entries.length })}</p>
            {publication && <p>{t("batchPublicationHint")}</p>}
            {entries.map((entry) => (
              <DetailSection
                key={entry.student_id}
                title={names[entry.student_id] ?? t("unknownPerson")}
              >
                {"value" in entry ? (
                  <p>{entry.value}</p>
                ) : "status" in entry ? (
                  <p>{t(entry.status)}</p>
                ) : null}
                {"recipients" in entry && (
                  <p>{t("batchRecipients", { count: entry.recipients.length })}</p>
                )}
                {entry.conflicts.length > 0 && (
                  <ul>
                    {entry.conflicts.map((code) => (
                      <li key={code}>{t(code)}</li>
                    ))}
                  </ul>
                )}
              </DetailSection>
            ))}
            {!data.confirmation_available && <p role="alert">{t("batchBlocked")}</p>}
            {command.isError && (
              <ErrorState error={command.error} onRetry={() => void preview.refetch()} />
            )}
            <div className="page-actions">
              <Button variant="secondary" disabled={command.isPending} onClick={onClose}>
                {t("batchBack")}
              </Button>
              <Button
                disabled={!data.confirmation_available || preview.isFetching}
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
                    .then(onSaved)
                    .catch(() => {});
                }}
              >
                {t(publication ? "publish" : "batchSave")}
              </Button>
            </div>
          </div>
        )
      )}
    </Panel>
  );
}
