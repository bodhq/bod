import type { PolicyRead } from "@bod/api-client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { datasetMessageKey } from "../../i18n/system";
import { CommandForm } from "../../records/components/CommandForm";
import { DateText } from "../../time/components/DateText";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Input } from "../../ui/forms/Input";
import { Textarea } from "../../ui/forms/Textarea";
import { DetailList } from "../../ui/layout/Detail";
import { DisclosureSummary } from "../../ui/layout/DisclosureSummary";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { RecordRow } from "../../ui/layout/RecordRow";
import { ValueText } from "../../ui/layout/ValueText";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { systemQueries, useSystemActions } from "../api";

export function DataPolicies({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation();
  const query = useQuery(systemQueries.policies());
  const [selected, select] = useState<PolicyRead | null>(null);
  if (selected && canManage && query.isSuccess)
    return <PolicyForm key={selected.dataset} policy={selected} onClose={() => select(null)} />;
  return (
    <Panel className="ui-stack">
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
            <RecordRow
              key={row.dataset}
              title={<DatasetName value={row.dataset} />}
              metadata={
                <ValueText emphasis tone={row.configured ? "success" : "neutral"}>
                  {t(row.configured ? "system.configured" : "system.unconfigured")}
                </ValueText>
              }
              actions={
                canManage && (
                  <NavigationButton size="default" onClick={() => select(row)}>
                    {t("system.editPolicy")}{" "}
                    <span className="sr-only">
                      <DatasetName value={row.dataset} />
                    </span>
                  </NavigationButton>
                )
              }
            >
              {row.configured && <PolicyDetails policy={row} />}
            </RecordRow>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function PolicyDetails({ policy }: { policy: PolicyRead }) {
  const { t } = useTranslation();
  const fallback = t("common.notAvailable");
  return (
    <details>
      <DisclosureSummary>
        {t("system.policyDetails")}{" "}
        <span className="sr-only">
          <DatasetName value={policy.dataset} />
        </span>
      </DisclosureSummary>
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
    </details>
  );
}

function PolicyForm({ policy, onClose }: { policy: PolicyRead; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useSystemActions();
  const [values, set] = useState({
    purpose: policy.purpose ?? "",
    lawful_basis: policy.lawful_basis ?? "",
    source: policy.source ?? "",
    recipients: (policy.recipients ?? []).join("\n"),
    retention_rule: policy.retention_rule ?? "",
    days: policy.retention_days?.toString() ?? "",
  });
  const recipients = values.recipients
    .split(/\r?\n/)
    .map((value) => value.trim())
    .filter(Boolean);
  const days = values.days ? Number(values.days) : null;
  const invalidDays = days !== null && (!Number.isInteger(days) || days < 1 || days > 36500);
  const invalidRecipients = !recipients.length || recipients.length > 100;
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
      disabled={missing || invalidRecipients || invalidDays}
      onSubmit={() =>
        actions.policy(policy.dataset, {
          purpose: values.purpose.trim(),
          lawful_basis: values.lawful_basis.trim(),
          source: values.source.trim(),
          retention_rule: values.retention_rule.trim(),
          recipients,
          retention_days: days,
          expected_revision: policy.revision,
        })
      }
    >
      <p>
        <DatasetName value={policy.dataset} />
      </p>
      <p className="panel-description">{t("system.policyRequired")}</p>
      <div className="ui-form-grid" data-layout="filters">
        <Textarea
          required
          maxLength={2000}
          label={t("system.purpose")}
          value={values.purpose}
          onChange={(event) => set({ ...values, purpose: event.target.value })}
        />
        <Textarea
          required
          maxLength={2000}
          label={t("system.lawfulBasis")}
          value={values.lawful_basis}
          onChange={(event) => set({ ...values, lawful_basis: event.target.value })}
        />
      </div>
      <div className="ui-form-grid" data-layout="filters">
        <Textarea
          required
          maxLength={2000}
          label={t("system.source")}
          value={values.source}
          onChange={(event) => set({ ...values, source: event.target.value })}
        />
        <Textarea
          required
          label={t("system.recipients")}
          description={t("system.recipientsHint")}
          error={!!values.recipients && invalidRecipients && t("system.recipientLimit")}
          value={values.recipients}
          onChange={(event) => set({ ...values, recipients: event.target.value })}
        />
      </div>
      <div className="ui-form-grid" data-layout="filters">
        <Input
          type="number"
          min={1}
          max={36500}
          step={1}
          label={t("system.retentionDays")}
          error={invalidDays && t("system.invalidDays")}
          value={values.days}
          onChange={(event) => set({ ...values, days: event.target.value })}
        />
        <Textarea
          required
          maxLength={2000}
          label={t("system.retentionRule")}
          value={values.retention_rule}
          onChange={(event) => set({ ...values, retention_rule: event.target.value })}
        />
      </div>
    </CommandForm>
  );
}

function DatasetName({ value }: { value: string }) {
  const { t } = useTranslation();
  const key = datasetMessageKey(value);
  return <>{key ? t(key) : value}</>;
}
