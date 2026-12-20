import type { PolicyRead } from "@bod/api-client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { useTranslation } from "../../i18n/runtime";
import { datasetMessageKey } from "../../i18n/system";
import { CommandForm } from "../../records/components/CommandForm";
import { DateText } from "../../time/components/DateText";
import { Button } from "../../ui/actions/Button";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Input } from "../../ui/forms/Input";
import { Textarea } from "../../ui/forms/Textarea";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { RecordRow } from "../../ui/layout/RecordRow";
import { systemQueries, useSystemActions } from "../api";

export function DataPolicies() {
  const { t } = useTranslation();
  const can = usePermissions();
  const query = useQuery(systemQueries.policies());
  const [selected, select] = useState<PolicyRead | null>(null);
  if (selected)
    return <PolicyForm key={selected.dataset} policy={selected} onClose={() => select(null)} />;
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("system.policies")} description={t("system.policiesHint")} />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <ul className="ui-plain-list">
          {query.data.map((row) => (
            <RecordRow
              key={row.dataset}
              title={<DatasetName value={row.dataset} />}
              actions={
                (can("school.manage") || can("roles.manage")) && (
                  <Button variant="secondary" onClick={() => select(row)}>
                    {t("system.editPolicy")}
                  </Button>
                )
              }
            >
              <p>{t(row.configured ? "system.configured" : "system.unconfigured")}</p>
              {row.purpose && <p>{row.purpose}</p>}
              {row.retention_rule && <p>{row.retention_rule}</p>}
              {row.reviewed_at && <DateText value={row.reviewed_at} includeTime />}
            </RecordRow>
          ))}
        </ul>
      )}
    </Panel>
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
  return (
    <CommandForm
      recoverable
      title={t("system.editPolicy")}
      values={values}
      onClose={onClose}
      disabled={
        !values.purpose.trim() ||
        !values.lawful_basis.trim() ||
        !values.source.trim() ||
        !values.retention_rule.trim() ||
        !recipients.length ||
        recipients.length > 100 ||
        (days !== null && (!Number.isInteger(days) || days < 1 || days > 36500))
      }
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
      <p className="panel-description">{t("system.policiesHint")}</p>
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
