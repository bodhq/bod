import type {
  Comparison,
  PeriodComparison,
  PeriodTotalsInput,
  PeriodTotalsOutput,
  Summary,
  TotalsInput,
  TotalsOutput,
  WorkplaceRead,
} from "@bod/api-client";

import {
  addDays,
  Badge,
  Button,
  DatePicker,
  DateRangePicker,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  DialogActions,
  dateLabel,
  downloadText,
  EmptyState,
  ErrorState,
  Inline,
  InlineNotice,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  Stack,
  SupportingText,
  Textarea,
  toast,
  today,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import {
  comparePersonnelPeriods,
  comparePersonnelSummary,
  exportPersonnelSummary,
  personnelQueries,
} from "../api";

export function PersonnelSummaryPanel({
  organizationId,
  workplaces,
}: {
  organizationId: string;
  workplaces: WorkplaceRead[];
}) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const canRead = can("personnel.read");
  const canExport = can("personnel.export");
  const [asOf, setAsOf] = useState(() => today());
  const [exportRequested, setExportRequested] = useState(false);
  const [comparingSummary, setComparingSummary] = useState(false);

  const [periodRange, setPeriodRange] = useState(() => {
    const start = today();
    return { from: start, to: addDays(start, 29) };
  });
  const [comparingPeriod, setComparingPeriod] = useState(false);

  const workplaceNames = useMemo(
    () => new Map(workplaces.map((item) => [item.id, `${item.code} ${item.name}`])),
    [workplaces],
  );

  const summaryQuery = useQuery(personnelQueries.summary(organizationId, asOf, canRead));
  const exportPreviewQuery = useQuery(
    personnelQueries.exportPreview(organizationId, asOf, canExport && exportRequested),
  );
  const exportMutation = useMutation({
    mutationFn: async () => {
      const preview = exportPreviewQuery.data;
      if (!preview) throw new Error("Missing export preview");
      return exportPersonnelSummary({
        organization_id: preview.organization_id,
        as_of: preview.as_of,
        expected_revision: preview.revision,
      });
    },
    onSuccess: (exported) => {
      downloadText(
        `personnel-summary-${exported.as_of}.json`,
        JSON.stringify(exported, null, 2),
        "application/json",
      );
      toast.success(t("personnel.summary.exported"));
    },
  });

  const validPeriodRange =
    !!periodRange.from && !!periodRange.to && periodRange.from <= periodRange.to;
  const periodEndExclusive = validPeriodRange ? addDays(periodRange.to, 1) : "";
  const periodQuery = useQuery(
    personnelQueries.periodSummary(
      organizationId,
      periodRange.from,
      periodEndExclusive,
      canRead && validPeriodRange,
    ),
  );

  return (
    <Stack>
      <Panel stack>
        <PanelHeader
          title={t("personnel.summary.title")}
          description={t("personnel.summary.hint")}
        />
        <PanelToolbar
          align="end"
          actions={
            <Inline>
              {canRead && summaryQuery.data && (
                <Button variant="secondary" onClick={() => setComparingSummary(true)}>
                  {t("personnel.summary.compareAction")}
                </Button>
              )}
              {canExport && (
                <Button
                  variant="secondary"
                  disabled={!organizationId || !asOf}
                  onClick={() => {
                    setExportRequested(true);
                    if (exportRequested) void exportPreviewQuery.refetch();
                  }}
                >
                  {t("personnel.summary.exportPrepare")}
                </Button>
              )}
            </Inline>
          }
        >
          <DatePicker
            required
            label={t("personnel.summary.asOf")}
            value={asOf}
            onChange={(value) => {
              setAsOf(value);
              setExportRequested(false);
            }}
          />
        </PanelToolbar>

        {exportRequested && canExport && (
          <>
            {exportPreviewQuery.isPending ? (
              <LoadingState />
            ) : exportPreviewQuery.error ? (
              <ErrorState
                error={exportPreviewQuery.error}
                onRetry={() => exportPreviewQuery.refetch()}
              />
            ) : exportPreviewQuery.data ? (
              <InlineNotice
                kind="info"
                title={t("personnel.summary.exportPrepare")}
                description={t("personnel.summary.exportReady", {
                  revision: exportPreviewQuery.data.revision.slice(0, 12),
                })}
                actions={
                  <Button
                    disabled={exportMutation.isPending}
                    onClick={() => exportMutation.mutate()}
                  >
                    {t("personnel.summary.exportConfirm")}
                  </Button>
                }
              />
            ) : null}
            {exportMutation.error && <ErrorState error={exportMutation.error} />}
          </>
        )}

        {!organizationId ? (
          <EmptyState title={t("personnel.needOrganization")} />
        ) : !canRead ? (
          <EmptyState title={t("personnel.summary.hint")} />
        ) : summaryQuery.isPending ? (
          <LoadingState />
        ) : summaryQuery.error ? (
          <ErrorState error={summaryQuery.error} onRetry={() => summaryQuery.refetch()} />
        ) : (
          <SummaryDetails summary={summaryQuery.data} workplaceNames={workplaceNames} />
        )}
      </Panel>

      {canRead && (
        <Panel stack>
          <PanelHeader
            title={t("personnel.period.title")}
            description={t("personnel.period.hint")}
          />
          <PanelToolbar
            align="end"
            actions={
              periodQuery.data ? (
                <Button variant="secondary" onClick={() => setComparingPeriod(true)}>
                  {t("personnel.period.compareAction")}
                </Button>
              ) : undefined
            }
          >
            <DateRangePicker
              required
              label={t("personnel.period.range")}
              value={periodRange}
              onChange={setPeriodRange}
            />
          </PanelToolbar>
          {!organizationId ? (
            <EmptyState title={t("personnel.needOrganization")} />
          ) : !validPeriodRange ? (
            <EmptyState title={t("personnel.period.empty")} />
          ) : periodQuery.isPending ? (
            <LoadingState />
          ) : periodQuery.error ? (
            <ErrorState error={periodQuery.error} onRetry={() => periodQuery.refetch()} />
          ) : (
            <DetailSection
              title={t("personnel.period.segments", { count: periodQuery.data.periods.length })}
            >
              <ul className="ui-plain-list">
                {periodQuery.data.periods.map((segment) => (
                  <RecordRow
                    key={`${segment.valid_from}:${segment.valid_to}`}
                    title={t("personnel.period.interval", {
                      from: dateLabel(segment.valid_from),
                      to: dateLabel(addDays(segment.valid_to, -1)),
                    })}
                  >
                    <TotalsDetail totals={segment.organization} />
                  </RecordRow>
                ))}
              </ul>
            </DetailSection>
          )}
        </Panel>
      )}

      {comparingSummary && summaryQuery.data && (
        <CompareSummaryDialog
          summary={summaryQuery.data}
          workplaceNames={workplaceNames}
          onClose={() => setComparingSummary(false)}
        />
      )}

      {comparingPeriod && periodQuery.data && (
        <ComparePeriodDialog
          organizationId={organizationId}
          validFrom={periodQuery.data.valid_from}
          validTo={periodQuery.data.valid_to}
          revision={periodQuery.data.revision}
          initialPeriods={periodQuery.data.periods}
          onClose={() => setComparingPeriod(false)}
        />
      )}
    </Stack>
  );
}

function TotalsDetail({ totals }: { totals: TotalsOutput }) {
  const { t } = useTranslation("school");
  return (
    <DetailList
      layout="summary"
      items={[
        { key: "people", label: t("personnel.summary.people"), value: String(totals.people) },
        {
          key: "relationships",
          label: t("personnel.summary.relationships"),
          value: String(totals.relationships),
        },
        {
          key: "fte",
          label: t("personnel.summary.fte"),
          value: String(totals.amounts.fte ?? "0"),
        },
        {
          key: "hours",
          label: t("personnel.summary.hoursPerWeek"),
          value: String(totals.amounts.hours_per_week ?? "0"),
        },
        {
          key: "periods",
          label: t("personnel.summary.teachingPeriods"),
          value: String(totals.teaching_periods),
        },
      ]}
    />
  );
}

function SummaryDetails({
  summary,
  workplaceNames,
}: {
  summary: Summary;
  workplaceNames: Map<string, string>;
}) {
  const { t } = useTranslation("school");
  const sites = Object.entries(summary.workplaces);
  return (
    <>
      <SupportingText>
        {t("personnel.summary.revision")}: {summary.revision.slice(0, 12)}
      </SupportingText>
      <DetailSection title={t("personnel.summary.organization")}>
        <TotalsDetail totals={summary.organization} />
      </DetailSection>
      <DetailSection title={t("personnel.summary.workplaces")}>
        {!sites.length ? (
          <EmptyState title={t("personnel.summary.noWorkplaces")} />
        ) : (
          <ul className="ui-plain-list">
            {sites.map(([workplaceId, totals]) => (
              <RecordRow key={workplaceId} title={workplaceNames.get(workplaceId) ?? workplaceId}>
                <TotalsDetail totals={totals} />
              </RecordRow>
            ))}
          </ul>
        )}
      </DetailSection>
    </>
  );
}

function CompareSummaryDialog({
  summary,
  workplaceNames,
  onClose,
}: {
  summary: Summary;
  workplaceNames: Map<string, string>;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const [payloadText, setPayloadText] = useState(() =>
    JSON.stringify({ organization: summary.organization, workplaces: summary.workplaces }, null, 2),
  );
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<Comparison | null>(null);
  const mutation = useMutation({
    mutationFn: comparePersonnelSummary,
    onSuccess: (data) => setResult(data),
  });

  const runComparison = () => {
    setParseError(null);
    setResult(null);
    let parsed: { organization?: TotalsInput; workplaces?: Record<string, TotalsInput> };
    try {
      parsed = JSON.parse(payloadText) as {
        organization?: TotalsInput;
        workplaces?: Record<string, TotalsInput>;
      };
    } catch {
      setParseError(t("personnel.summary.compareInvalidJson"));
      return;
    }
    if (!parsed || typeof parsed !== "object" || !parsed.organization || !parsed.workplaces) {
      setParseError(t("personnel.summary.compareInvalidJson"));
      return;
    }
    mutation.mutate({
      organization_id: summary.organization_id,
      as_of: summary.as_of,
      expected_revision: summary.revision,
      organization: parsed.organization,
      workplaces: parsed.workplaces,
    });
  };

  return (
    <Dialog open title={t("personnel.summary.compareTitle")} onClose={onClose}>
      <Stack>
        <SupportingText>{t("personnel.summary.compareHint")}</SupportingText>
        <Textarea
          label={t("personnel.summary.compareInput")}
          value={payloadText}
          rows={10}
          onChange={(event) => setPayloadText(event.target.value)}
        />
        {parseError && (
          <InlineNotice
            kind="locked"
            title={t("personnel.summary.compareTitle")}
            description={parseError}
          />
        )}
        {mutation.error && <ErrorState error={mutation.error} />}
        {result && (
          <Stack>
            <InlineNotice
              kind={result.matches ? "ready" : "locked"}
              title={t("personnel.summary.compareTitle")}
              description={t(
                result.matches
                  ? "personnel.summary.compareMatches"
                  : "personnel.summary.compareDiffers",
              )}
            />
            {!result.matches && (
              <DetailList
                items={[
                  ...(result.organization_fields.length
                    ? [
                        {
                          key: "org",
                          label: t("personnel.summary.orgDiff"),
                          value: result.organization_fields.join(", "),
                        },
                      ]
                    : []),
                  ...(result.missing_workplaces.length
                    ? [
                        {
                          key: "missing",
                          label: t("personnel.summary.missingWorkplaces"),
                          value: result.missing_workplaces
                            .map((id) => workplaceNames.get(id) ?? id)
                            .join(", "),
                        },
                      ]
                    : []),
                  ...(result.unknown_workplaces.length
                    ? [
                        {
                          key: "unknown",
                          label: t("personnel.summary.unknownWorkplaces"),
                          value: result.unknown_workplaces
                            .map((id) => workplaceNames.get(id) ?? id)
                            .join(", "),
                        },
                      ]
                    : []),
                  ...(Object.keys(result.changed_workplaces).length
                    ? [
                        {
                          key: "changed",
                          label: t("personnel.summary.changedWorkplaces"),
                          value: Object.entries(result.changed_workplaces)
                            .map(
                              ([id, fields]) =>
                                `${workplaceNames.get(id) ?? id}: ${fields.join(", ")}`,
                            )
                            .join("; "),
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </Stack>
        )}
        <DialogActions>
          <Button variant="secondary" onClick={onClose}>
            {t("admin.back")}
          </Button>
          <Button disabled={mutation.isPending} onClick={runComparison}>
            {t("personnel.summary.compareRun")}
          </Button>
        </DialogActions>
      </Stack>
    </Dialog>
  );
}

function ComparePeriodDialog({
  organizationId,
  validFrom,
  validTo,
  revision,
  initialPeriods,
  onClose,
}: {
  organizationId: string;
  validFrom: string;
  validTo: string;
  revision: string;
  initialPeriods: PeriodTotalsOutput[];
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const [payloadText, setPayloadText] = useState(() => JSON.stringify(initialPeriods, null, 2));
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<PeriodComparison | null>(null);
  const mutation = useMutation({
    mutationFn: comparePersonnelPeriods,
    onSuccess: (data) => setResult(data),
  });

  const runComparison = () => {
    setParseError(null);
    setResult(null);
    let parsed: PeriodTotalsInput[];
    try {
      const value = JSON.parse(payloadText) as unknown;
      if (!Array.isArray(value)) throw new Error("Not an array");
      parsed = value as PeriodTotalsInput[];
    } catch {
      setParseError(t("personnel.period.compareInvalidJson"));
      return;
    }
    mutation.mutate({
      organization_id: organizationId,
      valid_from: validFrom,
      valid_to: validTo,
      expected_revision: revision,
      periods: parsed,
    });
  };

  return (
    <Dialog open title={t("personnel.period.compareTitle")} onClose={onClose}>
      <Stack>
        <SupportingText>{t("personnel.period.compareHint")}</SupportingText>
        <Textarea
          label={t("personnel.period.compareInput")}
          value={payloadText}
          rows={10}
          onChange={(event) => setPayloadText(event.target.value)}
        />
        {parseError && (
          <InlineNotice
            kind="locked"
            title={t("personnel.period.compareTitle")}
            description={parseError}
          />
        )}
        {mutation.error && <ErrorState error={mutation.error} />}
        {result && (
          <Stack>
            <InlineNotice
              kind={result.matches ? "ready" : "locked"}
              title={t("personnel.period.compareTitle")}
              description={
                result.matches
                  ? t("personnel.period.compareMatches")
                  : t("personnel.period.compareDiffers", { count: result.differences.length })
              }
            />
            {result.differences.length > 0 && (
              <ul className="ui-plain-list">
                {result.differences.map((diff) => (
                  <RecordRow
                    key={`${diff.valid_from}:${diff.valid_to}`}
                    title={t("personnel.period.interval", {
                      from: dateLabel(diff.valid_from),
                      to: dateLabel(addDays(diff.valid_to, -1)),
                    })}
                    badge={
                      <Badge kind="status" tone="warning">
                        {t(
                          diff.missing_period
                            ? "personnel.period.missingPeriod"
                            : "personnel.period.changedPeriod",
                        )}
                      </Badge>
                    }
                  >
                    <DetailList
                      layout="summary"
                      items={[
                        {
                          key: "interval",
                          label: t("admin.period"),
                          value: (
                            <>
                              <DateText value={diff.valid_from} />
                              {" – "}
                              <DateText value={addDays(diff.valid_to, -1)} />
                            </>
                          ),
                        },
                        ...(diff.differences?.organization_fields.length
                          ? [
                              {
                                key: "org",
                                label: t("personnel.summary.orgDiff"),
                                value: diff.differences.organization_fields.join(", "),
                              },
                            ]
                          : []),
                      ]}
                    />
                  </RecordRow>
                ))}
              </ul>
            )}
          </Stack>
        )}
        <DialogActions>
          <Button variant="secondary" onClick={onClose}>
            {t("admin.back")}
          </Button>
          <Button disabled={mutation.isPending} onClick={runComparison}>
            {t("personnel.summary.compareRun")}
          </Button>
        </DialogActions>
      </Stack>
    </Dialog>
  );
}
