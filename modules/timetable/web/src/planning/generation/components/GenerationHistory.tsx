import type { useGeneration } from "../hooks/useGeneration";

import {
  Badge,
  Button,
  DataTable,
  DateText,
  ErrorState,
  LoadingState,
  LoadMore,
  Panel,
  PanelHeader,
  Stack,
  SupportingText,
  useTranslation,
} from "@bod/core";

import { generationStatus } from "../status";

export function GenerationHistory({
  model: m,
  editing,
  stale,
  pending,
  active,
  onOpen,
}: {
  model: ReturnType<typeof useGeneration>;
  editing: boolean;
  stale: boolean;
  pending: boolean;
  active: boolean;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const run = m.result.data?.run;
  return (
    ((m.runs.isSuccess && m.runs.data.length > 0) || m.runs.isError || m.runs.isPending) && (
      <Panel stack>
        <PanelHeader title={t("generator.historyTitle")} description={t("generator.historyHint")} />
        {m.runs.isPending ? (
          <LoadingState layout="list">{t("generator.loadingRun")}</LoadingState>
        ) : m.runs.isError ? (
          <ErrorState error={m.runs.error} onRetry={m.runs.refetch} />
        ) : (
          <>
            <DataTable
              label={t("generator.historyTitle")}
              rows={m.runs.data ?? []}
              getKey={(row) => row.id}
              columns={[
                {
                  key: "date",
                  label: t("generator.historyTime"),
                  render: (row) => (
                    <Stack spacing="label">
                      <DateText value={row.created_at} includeTime />
                      {typeof row.request.time_limit_seconds === "number" && (
                        <SupportingText as="span">
                          {t("generator.budget")}{" "}
                          {t("generator.elapsedSeconds", { count: row.request.time_limit_seconds })}
                        </SupportingText>
                      )}
                    </Stack>
                  ),
                },
                {
                  key: "mode",
                  label: t("generator.historyMode"),
                  render: (row) =>
                    row.request.mode === "full" ||
                    row.request.mode === "fill" ||
                    row.request.mode === "improve"
                      ? t(`generator.${row.request.mode}`)
                      : t("generator.open"),
                },
                {
                  key: "state",
                  label: t("generator.historyState"),
                  render: (row) => (
                    <Badge
                      kind="status"
                      variant="plain"
                      tone={
                        row.accepted_at
                          ? "success"
                          : row.status === "failed" || row.status === "infeasible"
                            ? "danger"
                            : "neutral"
                      }
                    >
                      {t(
                        row.id === run?.id
                          ? generationStatus(run, m.result.data?.result, stale)
                          : generationStatus(
                              row,
                              null,
                              !!m.revision && row.revision !== m.revision,
                            ),
                      )}
                    </Badge>
                  ),
                },
              ]}
              actions={(row) =>
                !editing && row.id === m.runId ? (
                  <span aria-current="true">{t("generator.currentRun")}</span>
                ) : (
                  <Button
                    variant="secondary"
                    disabled={pending || active}
                    onClick={() => onOpen(row.id)}
                  >
                    {t(row.has_result ? "generator.openRun" : "generator.openHistory")}
                  </Button>
                )
              }
            />
            <LoadMore {...m.runs.continuation} />
          </>
        )}
      </Panel>
    )
  );
}
