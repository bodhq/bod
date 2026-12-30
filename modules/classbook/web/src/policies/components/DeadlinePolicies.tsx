import type { DeadlinePoliciesRead } from "@bod/api-client";

import {
  addDays,
  Badge,
  Button,
  CommandForm,
  DatePicker,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  NavigationButton,
  RecordRow,
  SettingsList,
  Stack,
  SwitchField,
  today,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { Timer } from "lucide-react";
import { useState } from "react";

import { useCreateDeadlinePolicy, useDeadlinePolicies } from "../api";

// pro otevreni pravidel terminu, konkretni termin ukaz u zaznamu.
export function DeadlinePoliciesButton() {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  if (!can("classbook.manage") && !can("attendance.excuse")) return null;
  return (
    <>
      <NavigationButton
        size="default"
        aria-label={t("policy.title")}
        title={t("policy.title")}
        onClick={() => setOpen(true)}
      >
        <Timer aria-hidden="true" size={18} />
        <span className="deadline-policies-label">{t("policy.title")}</span>
      </NavigationButton>
      {open && <DeadlinePolicies onClose={() => setOpen(false)} />}
    </>
  );
}

function DeadlinePolicies({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
  const query = useDeadlinePolicies();
  const [editing, setEditing] = useState(false);
  return (
    <Dialog
      open
      size="wide"
      title={t("policy.title")}
      description={t("policy.hint")}
      onClose={onClose}
      showCancel
    >
      <Stack>
        {editing && query.data && (
          <PolicyForm data={query.data} onClose={() => setEditing(false)} />
        )}
        {query.isPending ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : (
          <>
            {can("classbook.manage") && (
              <div className="page-actions">
                <Button onClick={() => setEditing(true)}>{t("policy.create")}</Button>
              </div>
            )}
            {!query.data.policies.length ? (
              <EmptyState title={t("policy.empty")} />
            ) : (
              <ul className="ui-plain-list">
                {[...query.data.policies].reverse().map((row) => (
                  <RecordRow
                    key={row.id}
                    title={
                      <>
                        {t("policy.from")} <DateText value={row.effective_from} />
                      </>
                    }
                    badge={
                      <Badge kind="status" tone={row.enabled ? "success" : "neutral"}>
                        {t(row.enabled ? "policy.enabledValue" : "policy.disabledValue")}
                      </Badge>
                    }
                  >
                    {row.effective_from > today() && <p>{t("policy.future")}</p>}
                    {row.enabled && (
                      <>
                        <p>{t("policy.daysValue", { count: row.submission_days })}</p>
                        {row.reminder_days_before != null && (
                          <p>{t("policy.reminderValue", { count: row.reminder_days_before })}</p>
                        )}
                        {row.escalation_days_after != null && (
                          <p>{t("policy.escalationValue", { count: row.escalation_days_after })}</p>
                        )}
                      </>
                    )}
                    <p>{t("policy.timezone", { zone: row.timezone })}</p>
                    <p>{t("policy.version", { version: row.version })}</p>
                  </RecordRow>
                ))}
              </ul>
            )}
          </>
        )}
      </Stack>
    </Dialog>
  );
}

function PolicyForm({ data, onClose }: { data: DeadlinePoliciesRead; onClose: () => void }) {
  const { t } = useTranslation("classbook");

  const create = useCreateDeadlinePolicy();
  const current = [...data.policies].reverse().find((row) => row.effective_from <= today());
  const [values, set] = useState({
    from: data.policies.some((row) => row.effective_from === today())
      ? addDays(today(), 1)
      : today(),
    enabled: current?.enabled ?? true,
    days: current ? String(current.submission_days) : "",
    reminder: current?.reminder_days_before != null ? String(current.reminder_days_before) : "",
    escalation: current?.escalation_days_after != null ? String(current.escalation_days_after) : "",
  });
  const number = (raw: string) => /^\d+$/.test(raw) && Number(raw) <= 365;
  const dateValid =
    values.from >= today() &&
    (values.from !== today() || !data.policies.some((row) => row.effective_from === today()));
  const valid =
    dateValid &&
    (!values.enabled ||
      (number(values.days) &&
        (!values.reminder ||
          (number(values.reminder) && Number(values.reminder) <= Number(values.days))) &&
        (!values.escalation || number(values.escalation))));
  return (
    <CommandForm
      recoverable
      presentation="dialog"
      title={t("policy.create")}
      values={values}
      onClose={onClose}
      disabled={!valid}
      onSubmit={() =>
        create({
          expected_revision: data.revision,
          effective_from: values.from,
          enabled: values.enabled,
          submission_days: values.enabled ? Number(values.days) : 0,
          reminder_days_before: values.enabled && values.reminder ? Number(values.reminder) : null,
          escalation_days_after:
            values.enabled && values.escalation ? Number(values.escalation) : null,
        })
      }
    >
      <p className="panel-description">{t("policy.versionHint")}</p>
      <SettingsList>
        <DatePicker
          label={t("policy.from")}
          required
          value={values.from}
          onChange={(from) => set({ ...values, from })}
        />
        <SwitchField
          label={t("policy.enabled")}
          checked={values.enabled}
          onChange={(enabled) => set({ ...values, enabled })}
        />
        {values.enabled && (
          <Stack spacing="compact">
            <Input
              type="number"
              min={0}
              max={365}
              step={1}
              required
              label={t("policy.days")}
              value={values.days}
              onChange={(event) => set({ ...values, days: event.target.value })}
            />
            <FormGrid>
              <Input
                type="number"
                min={0}
                max={Number(values.days) || 0}
                step={1}
                label={t("policy.reminder")}
                value={values.reminder}
                onChange={(event) => set({ ...values, reminder: event.target.value })}
              />
              <Input
                type="number"
                min={0}
                max={365}
                step={1}
                label={t("policy.escalation")}
                value={values.escalation}
                onChange={(event) => set({ ...values, escalation: event.target.value })}
              />
            </FormGrid>
            <p className="field-description">{t("policy.optional")}</p>
          </Stack>
        )}
      </SettingsList>
      <p className="field-description">{t("policy.timezone", { zone: data.current_timezone })}</p>
    </CommandForm>
  );
}
