import type { Preview, SchoolContext, StudentAccount } from "@bod/api-client";

import {
  Badge,
  Button,
  ErrorState,
  FormActions,
  RecordRow,
  Stack,
  StepProgress,
  TaskPage,
  Textarea,
  useDiscardChanges,
  usePermissions,
  useTranslation,
  useUnsavedChanges,
  ValueText,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { schoolLimits as limits } from "../../../limits";
import { previewRegistry, registrySchoolContext, useRegistryActions } from "../../api";
import { AccountChoices } from "./AccountChoices";
import { SchoolContextSummary } from "./SchoolContextSummary";

export function ReconcileStudents({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("school");
  const actions = useRegistryActions();
  const can = usePermissions();
  const [accounts, setAccounts] = useState<StudentAccount[]>([]);
  const [reason, setReason] = useState("");
  const [snapshot, setSnapshot] = useState<{
    ids: string[];
    data: Preview;
    context: SchoolContext | null;
  } | null>(null);
  const prepare = useMutation({
    retry: false,
    mutationFn: async () => {
      actions.checkSession();
      const ids = accounts.map((row) => row.account_id);
      const [data, context] = await Promise.all([
        previewRegistry(ids),
        can("school.manage") ? registrySchoolContext(ids) : Promise.resolve(null),
      ]);
      actions.checkSession();
      const remaining = new Set(ids);
      if (
        !ids.length ||
        !data.preview_revision ||
        data.entries.length !== ids.length ||
        data.entries.some((row) => !remaining.delete(row.account_id)) ||
        (data.confirmation_available && data.entries.some((row) => row.status !== "ready"))
      )
        throw new Error(t("registry.stale"));
      return { ids, data, context };
    },
    onSuccess: setSnapshot,
  });
  const confirm = useMutation({
    retry: false,
    mutationFn: () => {
      if (!snapshot?.data.confirmation_available) throw new Error(t("registry.blocked"));
      return actions.reconcile({
        account_ids: snapshot.ids,
        expected_preview_revision: snapshot.data.preview_revision,
        reason: reason.trim(),
      });
    },
  });
  const pending = prepare.isPending || confirm.isPending;
  const dirty = !confirm.isSuccess && (!!accounts.length || !!reason);
  const close = useDiscardChanges(dirty, pending, onClose);
  useUnsavedChanges(dirty);
  const back = () => {
    setSnapshot(null);
    prepare.reset();
    confirm.reset();
  };
  return (
    <TaskPage
      open
      title={t("registry.import")}
      onClose={close}
      busy={pending}
      contentKey={confirm.isSuccess ? "result" : snapshot ? "preview" : "selection"}
    >
      <Stack>
        {confirm.isSuccess ? (
          <>
            <p role="status">{t("registry.done", { count: confirm.data.students.length })}</p>
            <div className="form-actions">
              <Button onClick={onClose}>{t("registry.close")}</Button>
            </div>
          </>
        ) : (
          <>
            <StepProgress
              current={snapshot ? 1 : 0}
              steps={[t("registry.selectStep"), t("registry.reviewStep")]}
            />
            <fieldset disabled={pending} className="ui-stack">
              {snapshot ? (
                <>
                  <p>{t("registry.reviewHint")}</p>
                  {!snapshot.data.confirmation_available && (
                    <p role="alert">{t("registry.blocked")}</p>
                  )}
                  <ul className="ui-plain-list">
                    {snapshot.data.entries.map((row) => (
                      <RecordRow
                        key={row.account_id}
                        title={
                          [row.first_name, row.last_name].filter(Boolean).join(" ") ||
                          accounts.find((a) => a.account_id === row.account_id)?.username
                        }
                        badge={
                          <Badge
                            kind="status"
                            tone={row.status === "ready" ? "success" : "warning"}
                          >
                            {t(`registry.${row.status}`)}
                          </Badge>
                        }
                      >
                        {snapshot.context && (
                          <SchoolContextSummary
                            account={row.account_id}
                            context={snapshot.context}
                          />
                        )}
                        {!!row.candidates.length && (
                          <>
                            <p>{t("registry.possiblePeople")}</p>
                            <ul>
                              {row.candidates.map((candidate) => (
                                <li key={candidate.registry_student_id}>
                                  {candidate.first_name} {candidate.last_name}
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                      </RecordRow>
                    ))}
                  </ul>
                  {!snapshot.data.confirmation_available && (
                    <div className="page-actions">
                      <Button
                        variant="secondary"
                        disabled={!snapshot.data.entries.some((row) => row.status === "ready")}
                        onClick={() => {
                          const ready = new Set(
                            snapshot.data.entries
                              .filter((row) => row.status === "ready")
                              .map((row) => row.account_id),
                          );
                          setAccounts((rows) => rows.filter((row) => ready.has(row.account_id)));
                          back();
                        }}
                      >
                        {t("registry.onlyReady")}
                      </Button>
                    </div>
                  )}
                  <Textarea
                    required
                    label={t("registry.reason")}
                    maxLength={limits.reconcileReason}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </>
              ) : (
                <>
                  <p>{t("registry.importHint")}</p>
                  <ValueText>{t("registry.selected", { count: accounts.length })}</ValueText>
                  <AccountChoices
                    selected={accounts.map((row) => row.account_id)}
                    onSelect={(row, checked) =>
                      setAccounts((rows) =>
                        checked
                          ? rows.some((item) => item.account_id === row.account_id) ||
                            rows.length >= limits.reconcileAccounts
                            ? rows
                            : [...rows, row]
                          : rows.filter((item) => item.account_id !== row.account_id),
                      )
                    }
                  />
                </>
              )}
            </fieldset>
            {prepare.error && <ErrorState error={prepare.error} />}
            {confirm.error && <ErrorState error={confirm.error} />}
            <FormActions
              onCancel={close}
              onBack={snapshot ? back : undefined}
              dirty={dirty}
              pending={pending}
              disabled={
                snapshot
                  ? !snapshot.data.confirmation_available || !reason.trim()
                  : !accounts.length
              }
              submitLabel={t(snapshot ? "registry.confirm" : "registry.preview")}
              onSubmit={() => (snapshot ? confirm.mutate() : prepare.mutate())}
            />
          </>
        )}
      </Stack>
    </TaskPage>
  );
}
