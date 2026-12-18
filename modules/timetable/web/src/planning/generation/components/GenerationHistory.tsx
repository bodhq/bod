import type { useGeneration } from "../hooks/useGeneration";

import {
  DataTable,
  DateText,
  ErrorState,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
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
    ((m.runs.isSuccess && (m.runs.data.length > 0 || m.runOffset > 0)) ||
      m.runs.isError ||
      m.runs.isPending) && (
      <Panel className="ui-stack">
        <PanelHeader title={t("generator.historyTitle")} description={t("generator.historyHint")} />
        {m.runs.isPending ? (
          <LoadingState>{t("generator.loadingRun")}</LoadingState>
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
                  render: (row) => <DateText value={row.created_at} includeTime />,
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
                  render: (row) =>
                    t(
                      row.id === run?.id
                        ? generationStatus(run, m.result.data?.result, stale)
                        : generationStatus(row, null, !!m.revision && row.revision !== m.revision),
                    ),
                },
              ]}
              actions={(row) =>
                !editing && row.id === m.runId ? (
                  <span aria-current="true">{t("generator.currentRun")}</span>
                ) : (
                  <NavigationButton
                    size="default"
                    disabled={pending || active}
                    onClick={() => onOpen(row.id)}
                  >
                    {t("generator.openRun")}
                  </NavigationButton>
                )
              }
            />
            <Pagination
              offset={m.runOffset}
              count={m.runs.data?.length ?? 0}
              pageSize={m.runPageSize}
              onChange={m.setRunOffset}
              pending={m.runs.isFetching}
            />
          </>
        )}
      </Panel>
    )
  );
}
