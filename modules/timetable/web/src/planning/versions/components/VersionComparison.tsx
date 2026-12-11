import {
  Badge,
  Button,
  DetailList,
  Dialog,
  DisclosureSummary,
  downloadCsv,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  Select,
  usePermissions,
  useRecordCatalog,
  useTranslation,
  ValueText,
} from "@bod/core";

import { analysisCs } from "../../analysis/messages";
import { useSnapshotComparison } from "../useSnapshotComparison";
import { useVersionOverview } from "../useVersionOverview";

export function VersionComparison({
  versionId,
  onClose,
  embedded = false,
}: {
  versionId: string;
  onClose: () => void;
  embedded?: boolean;
}) {
  const { t, i18n } = useTranslation("timetable"),
    m = useSnapshotComparison(versionId),
    can = usePermissions(),
    { resources } = useRecordCatalog();
  const aLabels = useVersionOverview(versionId),
    bLabels = useVersionOverview(m.selected);
  const number = (value: unknown) =>
    typeof value === "number"
      ? new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 }).format(value)
      : typeof value === "boolean"
        ? t(value ? "review.ready" : "review.notReady")
        : value == null
          ? "—"
          : typeof value === "object"
            ? JSON.stringify(value)
            : String(value);
  const resource = (name: string) => resources.find((row) => row.id === name);
  const value = (field: string, item: unknown) => {
    if (typeof item !== "string") return number(item);
    if (field.endsWith("_id")) {
      for (const overview of [aLabels, bLabels])
        for (const names of Object.values(overview.names)) {
          const label = names[item];
          if (label) return label;
        }
    }
    return item;
  };
  const label = (entity: string, field: string) =>
    resource(entity)?.fields.find((f) => f.name === field)?.label ?? field;
  const result = m.comparison.data;
  const content = (
    <div className="ui-stack">
      <Select
        searchable
        label={t("compare.after")}
        value={m.selected}
        onValueChange={m.setTarget}
        disabled={m.versions.isPending}
      >
        {(m.versions.data ?? []).map((row) => (
          <option key={String(row.id)} value={String(row.id)}>
            {String(row.name)}
          </option>
        ))}
      </Select>
      {m.versions.isError && <ErrorState error={m.versions.error} onRetry={m.versions.refetch} />}
      {(
        [
          {
            id: versionId,
            side: "before",
            query: m.a,
            overview: m.aOverview,
            selected: m.before,
            set: m.setBefore,
            offset: m.beforeOffset,
            change: m.setBeforeOffset,
            label: t("snapshots.before"),
          },
          {
            id: m.selected,
            side: "after",
            query: m.b,
            overview: m.bOverview,
            selected: m.after,
            set: m.setAfter,
            offset: m.afterOffset,
            change: m.setAfterOffset,
            label: t("snapshots.after"),
          },
        ] as const
      ).map((side) => (
        <div key={side.label} className="ui-stack">
          {side.query.isPending ? (
            <LoadingState>{t("compare.loading")}</LoadingState>
          ) : side.query.isError ? (
            <ErrorState error={side.query.error} onRetry={side.query.refetch} />
          ) : (
            <>
              <Select searchable label={side.label} value={side.selected} onValueChange={side.set}>
                <option value="">{t("snapshots.choose")}</option>
                {side.query.data.map((row) => (
                  <option key={row.id} value={row.id}>
                    {new Date(row.created_at).toLocaleString(i18n.resolvedLanguage)}{" "}
                    {row.revision.slice(0, 8)}
                  </option>
                ))}
              </Select>
              <Pagination
                offset={side.offset}
                count={side.query.data.length}
                pageSize={20}
                onChange={side.change}
              />
              {!side.query.data.length && <p>{t("snapshots.empty")}</p>}
            </>
          )}
          {can("timetable.edit") && (
            <Button
              variant="secondary"
              disabled={!side.overview.data || m.capture.isPending}
              onClick={() =>
                m.capture.mutate({
                  id: side.id,
                  revision: side.overview.data?.revision ?? "",
                  side: side.side,
                })
              }
            >
              {t("snapshots.capture")}
            </Button>
          )}
          {side.overview.isError && (
            <ErrorState error={side.overview.error} onRetry={side.overview.refetch} />
          )}
        </div>
      ))}
      {m.capture.isError && <ErrorState error={m.capture.error} />}
      {m.before &&
        m.after &&
        m.before !== m.after &&
        (m.comparison.isPending ? (
          <LoadingState>{t("compare.loading")}</LoadingState>
        ) : m.comparison.isError ? (
          <ErrorState error={m.comparison.error} onRetry={m.comparison.refetch} />
        ) : (
          result && (
            <>
              {(!result.scoring_comparable || !result.lineage_complete) && (
                <p>{t("snapshots.limited")}</p>
              )}
              <p>
                {t("commands.people", {
                  teachers: result.affected_teacher_count,
                  students: result.affected_student_count,
                })}
              </p>
              <Button
                variant="secondary"
                disabled={!result.differences.length}
                onClick={() =>
                  downloadCsv(
                    "bod-timetable-comparison.csv",
                    [
                      t("compare.type"),
                      t("snapshots.fields"),
                      t("compare.before"),
                      t("compare.after"),
                    ],
                    result.differences.flatMap((row) =>
                      row.fields.map((field) => [
                        t(`compare.${row.kind}`, { count: 1 }),
                        label(row.entity_type, field),
                        value(field, row.before?.[field]),
                        value(field, row.after?.[field]),
                      ]),
                    ),
                  )
                }
              >
                {t("commands.exportPage")}
              </Button>
              {!result.total ? (
                <EmptyState title={t("compare.noChanges")} />
              ) : (
                <ul className="ui-plain-list">
                  {result.differences.map((row) => (
                    <RecordRow
                      key={`${row.entity_type}:${row.root_id ?? row.before_id ?? row.after_id}:${JSON.stringify(row.fields)}`}
                      title={resource(row.entity_type)?.title ?? row.entity_type}
                      metadata={
                        <Badge
                          kind="count"
                          tone={
                            row.kind === "added"
                              ? "success"
                              : row.kind === "removed"
                                ? "warning"
                                : "info"
                          }
                        >
                          {t(`compare.${row.kind}`, { count: 1 })}
                        </Badge>
                      }
                    >
                      <DetailList
                        items={row.fields.map((field) => ({
                          key: field,
                          label: label(row.entity_type, field),
                          value: t("snapshots.value", {
                            before: value(field, row.before?.[field]),
                            after: value(field, row.after?.[field]),
                          }),
                        }))}
                      />
                    </RecordRow>
                  ))}
                </ul>
              )}
              <Pagination
                offset={m.offset}
                pageSize={20}
                count={result.differences.length}
                total={result.total}
                onChange={m.setOffset}
                pending={m.comparison.isFetching}
              />
              {!!result.total_metric_differences && (
                <details>
                  <DisclosureSummary>{t("snapshots.metrics")}</DisclosureSummary>
                  <ul className="ui-plain-list">
                    {result.metric_differences.map((row) => (
                      <RecordRow
                        key={`${row.code}:${JSON.stringify(row.parameters)}`}
                        title={
                          row.code in analysisCs
                            ? t(`analysis.${row.code}` as "analysis.otherMetric")
                            : t("analysis.otherMetric")
                        }
                        metadata={
                          <ValueText>
                            {t("snapshots.value", {
                              before: number(row.before_value),
                              after: number(row.after_value),
                            })}
                          </ValueText>
                        }
                      />
                    ))}
                  </ul>
                  <Pagination
                    offset={m.metricOffset}
                    pageSize={20}
                    count={result.metric_differences.length}
                    total={result.total_metric_differences}
                    onChange={m.setMetricOffset}
                    pending={m.comparison.isFetching}
                  />
                </details>
              )}
            </>
          )
        ))}
    </div>
  );
  return embedded ? (
    <Panel className="ui-stack">
      <PanelHeader title={t("compare.title")} description={t("snapshots.hint")} />
      {content}
    </Panel>
  ) : (
    <Dialog
      open
      title={t("compare.title")}
      description={t("snapshots.hint")}
      onClose={onClose}
      busy={m.capture.isPending}
      showCancel
      size="wide"
    >
      {content}
    </Dialog>
  );
}
