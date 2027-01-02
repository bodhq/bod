import type { DeadlinePoliciesRead } from "@bod/api-client";

import { zCreateDeadlinePolicy } from "@bod/api-client/zod.gen";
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
  useAuthStore,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { Timer } from "lucide-react";
import { useState } from "react";

import { useCreateDeadlinePolicy, useDeadlinePolicies } from "../api";

const limits = zCreateDeadlinePolicy.shape;
const escalation = limits.escalation_days_after.unwrap().unwrap();
const reminder = limits.reminder_days_before.unwrap().unwrap();

const validDays = (raw: string, field: typeof limits.submission_days) =>
  /^\d+$/.test(raw) && field.safeParse(Number(raw)).success;

// pro otevreni pravidel terminu, konkretni termin ukaz u zaznamu.
export function DeadlinePoliciesButton() {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  const session = useAuthStore((state) => state.sessionVersion);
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
      {open && <DeadlinePolicies key={session} onClose={() => setOpen(false)} />}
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
        {editing && can("classbook.manage") && query.data && (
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
  const [revision] = useState(data.revision);
  const stale = revision !== data.revision;
  const dateValid =
    values.from >= today() &&
    (values.from !== today() || !data.policies.some((row) => row.effective_from === today()));
  const valid =
    !stale &&
    dateValid &&
    (!values.enabled ||
      (validDays(values.days, limits.submission_days) &&
        (!values.reminder ||
          (validDays(values.reminder, reminder) &&
            Number(values.reminder) <= Number(values.days))) &&
        (!values.escalation || validDays(values.escalation, escalation))));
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
          expected_revision: revision,
          effective_from: values.from,
          enabled: values.enabled,
          submission_days: values.enabled ? Number(values.days) : 0,
          reminder_days_before: values.enabled && values.reminder ? Number(values.reminder) : null,
          escalation_days_after:
            values.enabled && values.escalation ? Number(values.escalation) : null,
        })
      }
    >
      {stale && <p role="alert">{t("administration.conflict")}</p>}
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
              min={limits.submission_days.minValue ?? undefined}
              max={limits.submission_days.maxValue ?? undefined}
              step={1}
              required
              label={t("policy.days")}
              value={values.days}
              onChange={(event) => set({ ...values, days: event.target.value })}
            />
            <FormGrid>
              <Input
                type="number"
                min={reminder.minValue ?? undefined}
                max={Math.min(Number(values.days) || 0, reminder.maxValue ?? Infinity)}
                step={1}
                label={t("policy.reminder")}
                value={values.reminder}
                onChange={(event) => set({ ...values, reminder: event.target.value })}
              />
              <Input
                type="number"
                min={escalation.minValue ?? undefined}
                max={escalation.maxValue ?? undefined}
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
