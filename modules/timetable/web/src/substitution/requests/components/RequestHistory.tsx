import type { useTeacherRequests } from "../hooks/useTeacherRequests";

import {
  BackButton,
  Badge,
  Button,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  Panel,
  PanelHeader,
  RecordRow,
  useConfirm,
  useTranslation,
} from "@bod/core";

import { RequestChangeSummary } from "./RequestChangeSummary";

export function RequestHistory({
  model: m,
  onBack,
}: {
  model: ReturnType<typeof useTeacherRequests>;
  onBack: () => void;
}) {
  const { t } = useTranslation("timetable");
  const confirm = useConfirm();
  return (
    <Panel stack>
      <div className="ui-master-detail-compact">
        <BackButton label={t("requests.new")} data-pane-focus onClick={onBack} />
      </div>
      <PanelHeader level="h3" title={t("requests.sent")} description={t("requests.historyHint")} />
      {m.requests.isPending ? (
        <LoadingState>{t("review.loading")}</LoadingState>
      ) : m.requests.isError ? (
        <ErrorState error={m.requests.error} onRetry={m.requests.refetch} />
      ) : !m.requests.data.length ? (
        <EmptyState title={t("requests.empty")} />
      ) : (
        <>
          <ul className="ui-plain-list">
            {m.requests.data.map((request) => (
              <RecordRow
                key={request.id}
                title={request.reason}
                metadata={
                  <>
                    <DateText value={request.created_at} />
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
                  </>
                }
                actions={
                  request.status === "proposed" && (
                    <Button
                      variant="secondary"
                      disabled={m.withdraw.isPending}
                      onClick={() =>
                        confirm({
                          title: t("requests.withdraw"),
                          description: t("requests.withdrawHint"),
                          confirmLabel: t("requests.withdraw"),
                          feedback: "withdrawn",
                          onConfirm: () => m.withdraw.mutateAsync(request.id),
                        })
                      }
                    >
                      {t("requests.withdraw")}
                    </Button>
                  )
                }
              >
                <RequestChangeSummary request={request} />
                {request.decision_note && <p>{request.decision_note}</p>}
              </RecordRow>
            ))}
          </ul>
          <LoadMore {...m.requests.continuation} />
        </>
      )}
      {m.withdraw.isError && <ErrorState error={m.withdraw.error} />}
    </Panel>
  );
}
