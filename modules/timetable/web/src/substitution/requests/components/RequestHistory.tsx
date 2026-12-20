import type { useTeacherRequests } from "../hooks/useTeacherRequests";

import {
  Badge,
  Button,
  DateBadge,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  useConfirm,
  useTranslation,
} from "@bod/core";
import { ArrowLeft } from "lucide-react";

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
    <Panel className="ui-stack">
      <div className="ui-master-detail-compact">
        <NavigationButton size="default" data-pane-focus onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          {t("requests.new")}
        </NavigationButton>
      </div>
      <PanelHeader title={t("requests.sent")} description={t("requests.historyHint")} />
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
                    <DateBadge value={request.created_at} />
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
          <Pagination
            offset={m.offset}
            pageSize={20}
            count={m.requests.data.length}
            pending={m.requests.isFetching}
            onChange={m.setOffset}
          />
        </>
      )}
      {m.withdraw.isError && <ErrorState error={m.withdraw.error} />}
    </Panel>
  );
}
