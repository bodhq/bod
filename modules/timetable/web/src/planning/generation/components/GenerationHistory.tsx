import type { useGeneration } from "../useGeneration";

import {
  Button,
  DateText,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  useTranslation,
  ValueText,
} from "@bod/core";

export function GenerationHistory({
  model: m,
  editing,
  pending,
  active,
  onOpen,
}: {
  model: ReturnType<typeof useGeneration>;
  editing: boolean;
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
          <LoadingState>{t("review.loading")}</LoadingState>
        ) : m.runs.isError ? (
          <ErrorState error={m.runs.error} onRetry={m.runs.refetch} />
        ) : (
          <>
            <ul className="ui-plain-list">
              {m.runs.data?.map((row) => (
                <RecordRow
                  key={row.id}
                  title={<DateText value={row.created_at} includeTime />}
                  metadata={
                    <ValueText>
                      {t(
                        row.accepted_at
                          ? "commands.applied"
                          : `generator.${row.id === run?.id ? run.status : row.status}`,
                      )}
                    </ValueText>
                  }
                  actions={
                    <Button
                      variant="secondary"
                      disabled={pending || active || (!editing && row.id === m.runId)}
                      onClick={() => {
                        onOpen(row.id);
                      }}
                    >
                      {t(
                        !editing && row.id === m.runId
                          ? "generator.currentRun"
                          : "generator.openRun",
                      )}
                    </Button>
                  }
                />
              ))}
            </ul>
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
