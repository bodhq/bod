import type { PolicyRead } from "@bod/api-client";
import type { ApiError } from "../../api/api-errors";

import { zPolicyWrite } from "@bod/api-client/zod.gen";
import { useQuery } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { datasetMessageKey } from "../../i18n/system";
import { CommandForm } from "../../records/components/CommandForm";
import { requireValue } from "../../records/require-value";
import { DateText } from "../../time/components/DateText";
import { Button } from "../../ui/actions/Button";
import { Badge } from "../../ui/feedback/Badge";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Input } from "../../ui/forms/Input";
import { Textarea } from "../../ui/forms/Textarea";
import { DetailList } from "../../ui/layout/Detail";
import { Stack } from "../../ui/layout/Flow";
import { FormGrid } from "../../ui/layout/FormGrid";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { RecordRow } from "../../ui/layout/RecordRow";
import { ValueText } from "../../ui/layout/ValueText";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { DetailPopover } from "../../ui/overlays/DetailPopover";
import { systemQueries, useSystemActions } from "../api";
import { comparePolicy, policyDraft, policyLabels } from "../policy-draft";

const fields = zPolicyWrite.shape;
const duration = fields.retention_days.unwrap().unwrap();
const daysRange = { min: requireValue(duration.minValue), max: requireValue(duration.maxValue) };
const recipientsSchema = fields.recipients.toJSONSchema();
const recipientsRange = {
  min: requireValue(recipientsSchema.minItems),
  max: requireValue(recipientsSchema.maxItems),
};

export function DataPolicies({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation();
  const query = useQuery(systemQueries.policies());
  const [selected, select] = useState<PolicyRead | null>(null);
  const status = (query.error as ApiError | null)?.status;
  const overlay = selected && canManage && status !== 401 && status !== 403 && (
    <PolicyForm
      key={selected.dataset}
      policy={selected}
      current={query.data?.find((row) => row.dataset === selected.dataset)}
      error={query.error}
      refreshing={query.isFetching}
      reload={() => void query.refetch()}
      onClose={() => select(null)}
    />
  );
  return (
    <Panel stack>
      {overlay}
      <PanelHeader title={t("system.policies")} description={t("system.policiesHint")} />
      {!canManage && <p className="panel-description">{t("system.readOnly")}</p>}
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !query.data.length ? (
        <EmptyState title={t("system.noPolicies")} />
      ) : (
        <ul className="ui-plain-list">
          {query.data.map((row) => (
            <PolicyRow
              key={row.dataset}
              row={row}
              onEdit={canManage ? () => select(row) : undefined}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function PolicyRow({ row, onEdit }: { row: PolicyRead; onEdit?: () => void }) {
  const { t } = useTranslation();
  const key = datasetMessageKey(row.dataset);
  const title = key ? t(key) : row.dataset;
  const badge = (
    <Badge kind="status" tone={row.configured ? "success" : "neutral"}>
      {t(row.configured ? "system.configured" : "system.unconfigured")}
    </Badge>
  );
  const label = t("system.policyDetails");
  const detail = (row.configured || row.dataset === "core.audit") && (
    <DetailPopover
      title={title}
      trigger={(props) => (
        <NavigationButton
          {...props}
          aria-label={t("system.policyDetailsFor", { name: title })}
          title={label}
        >
          <Info size={18} aria-hidden="true" />
        </NavigationButton>
      )}
    >
      {row.dataset === "core.audit" && <AuditRetention days={row.retention_days ?? null} />}
      {row.configured && <PolicyDetails policy={row} />}
    </DetailPopover>
  );
  return onEdit ? (
    <RecordRow
      title={title}
      badge={badge}
      open={{ label: t("system.editPolicy"), onClick: onEdit }}
      menu={detail}
    />
  ) : (
    <RecordRow title={title} badge={badge} actions={detail} />
  );
}

function PolicyDetails({ policy }: { policy: PolicyRead }) {
  const { t } = useTranslation();
  const fallback = t("common.notAvailable");
  return (
    <DetailList
      items={[
        { key: "purpose", label: t("system.purpose"), value: policy.purpose || fallback },
        { key: "basis", label: t("system.lawfulBasis"), value: policy.lawful_basis || fallback },
        { key: "source", label: t("system.source"), value: policy.source || fallback },
        {
          key: "recipients",
          label: t("system.recipients"),
          value: policy.recipients?.join(", ") || fallback,
        },
        {
          key: "rule",
          label: t("system.retentionRule"),
          value: policy.retention_rule || fallback,
        },
        ...(policy.retention_days == null
          ? []
          : [{ key: "days", label: t("system.fixedDays"), value: policy.retention_days }]),
        {
          key: "review",
          label: t("system.reviewed"),
          value: policy.reviewed_at ? (
            <DateText value={policy.reviewed_at} includeTime />
          ) : (
            fallback
          ),
        },
      ]}
    />
  );
}

function PolicyForm({
  policy,
  current,
  error,
  refreshing,
  reload,
  onClose,
}: {
  policy: PolicyRead;
  current?: PolicyRead;
  error: Error | null;
  refreshing: boolean;
  reload: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const actions = useSystemActions();
  const [base, setBase] = useState(policy);
  const [values, set] = useState(() => policyDraft(policy));
  const [rejected, reject] = useState(false);
  const comparison =
    current && current.revision !== base.revision ? comparePolicy(base, values, current) : null;
  const unavailable = !!error || !current || rejected || !!comparison || refreshing;
  const recipients = values.recipients
    .split(/\r?\n/)
    .map((value) => value.trim())
    .filter(Boolean);
  const days = values.days ? Number(values.days) : null;
  const invalidDays = !fields.retention_days.safeParse(days).success;
  const invalidRecipients = !fields.recipients.safeParse(recipients).success;
  const missing =
    !values.purpose.trim() ||
    !values.lawful_basis.trim() ||
    !values.source.trim() ||
    !values.retention_rule.trim();
  return (
    <CommandForm
      recoverable
      title={t("system.editPolicy")}
      values={values}
      onClose={onClose}
      disabled={unavailable || missing || invalidRecipients || invalidDays}
      errorKey={base.revision}
      onSubmit={async () => {
        try {
          return await actions.policy(policy.dataset, {
            purpose: values.purpose.trim(),
            lawful_basis: values.lawful_basis.trim(),
            source: values.source.trim(),
            retention_rule: values.retention_rule.trim(),
            recipients,
            retention_days: days,
            expected_revision: base.revision,
          });
        } catch (failure) {
          if ((failure as ApiError)?.reason === "stale_revision") {
            reject(true);
            reload();
          }
          throw failure;
        }
      }}
    >
      <p>
        <DatasetName value={policy.dataset} />
      </p>
      {error || !current || (rejected && !comparison) ? (
        <ErrorState message={t("system.policyReload")} onRetry={reload} />
      ) : (
        comparison && (
          <Stack>
            <p role="alert">{t("system.policyChanged")}</p>
            <DetailList
              items={comparison.changed.map((key) => ({
                key,
                label: t(policyLabels[key]),
                value: comparison.remote[key] || t("system.policyEmpty"),
              }))}
            />
            {!!comparison.conflicts.length && (
              <p>
                {t("system.policyOverlap", {
                  fields: comparison.conflicts.map((key) => t(policyLabels[key])).join(", "),
                })}
              </p>
            )}
            <div className="page-actions">
              <Button
                type="button"
                variant="secondary"
                disabled={refreshing}
                onClick={() => {
                  set(comparison.merged);
                  setBase(current);
                  reject(false);
                }}
              >
                {t(comparison.conflicts.length ? "system.policyKeep" : "system.policyMerge")}
              </Button>
              {!!comparison.conflicts.length && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={refreshing}
                  onClick={() => {
                    const merged = { ...comparison.merged };
                    for (const key of comparison.conflicts) merged[key] = comparison.remote[key];
                    set(merged);
                    setBase(current);
                    reject(false);
                  }}
                >
                  {t("system.policyTake")}
                </Button>
              )}
            </div>
          </Stack>
        )
      )}
      <p className="panel-description">{t("system.policyRequired")}</p>
      <FormGrid>
        <Textarea
          required
          maxLength={requireValue(fields.purpose.maxLength)}
          label={t("system.purpose")}
          value={values.purpose}
          onChange={(event) => set({ ...values, purpose: event.target.value })}
        />
        <Textarea
          required
          maxLength={requireValue(fields.lawful_basis.maxLength)}
          label={t("system.lawfulBasis")}
          value={values.lawful_basis}
          onChange={(event) => set({ ...values, lawful_basis: event.target.value })}
        />
      </FormGrid>
      <FormGrid>
        <Textarea
          required
          maxLength={requireValue(fields.source.maxLength)}
          label={t("system.source")}
          value={values.source}
          onChange={(event) => set({ ...values, source: event.target.value })}
        />
        <Textarea
          required
          label={t("system.recipients")}
          description={t("system.recipientsHint")}
          error={
            !!values.recipients && invalidRecipients && t("system.recipientLimit", recipientsRange)
          }
          value={values.recipients}
          onChange={(event) => set({ ...values, recipients: event.target.value })}
        />
      </FormGrid>
      <FormGrid>
        <Input
          type="number"
          min={daysRange.min}
          max={daysRange.max}
          step={1}
          label={t("system.retentionDays")}
          error={invalidDays && t("system.invalidDays", daysRange)}
          value={values.days}
          onChange={(event) => set({ ...values, days: event.target.value })}
        />
        <Textarea
          required
          maxLength={requireValue(fields.retention_rule.maxLength)}
          label={t("system.retentionRule")}
          value={values.retention_rule}
          onChange={(event) => set({ ...values, retention_rule: event.target.value })}
        />
      </FormGrid>
      {policy.dataset === "core.audit" && !invalidDays && <AuditRetention days={days} />}
    </CommandForm>
  );
}

function AuditRetention({ days }: { days: number | null }) {
  const { t } = useTranslation();
  const [asOf] = useState(() => Date.now());
  const cutoff =
    days !== null && duration.safeParse(days).success
      ? new Date(asOf - days * 86_400_000).toISOString()
      : null;
  return (
    <div className="ui-stack" role="status">
      <ValueText tone="warning" emphasis>
        {t("system.auditManual")}
      </ValueText>
      {cutoff ? (
        <DetailList
          items={[
            {
              key: "cutoff",
              label: t("system.auditCutoff"),
              value: <DateText value={cutoff} includeTime />,
            },
          ]}
        />
      ) : (
        <p>{t("system.auditNoDays")}</p>
      )}
      {cutoff && <p className="panel-description">{t("system.auditPreviewHint")}</p>}
    </div>
  );
}

function DatasetName({ value }: { value: string }) {
  const { t } = useTranslation();
  const key = datasetMessageKey(value);
  return <>{key ? t(key) : value}</>;
}
