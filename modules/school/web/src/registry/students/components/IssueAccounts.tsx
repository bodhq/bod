import type { AccountChoice, AccountIssued } from "@bod/api-client";

import { zAccountChoice } from "@bod/api-client/zod.gen";
import {
  Button,
  ChoiceGroup,
  DateText,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  RecordRow,
  StepProgress,
  useConfirm,
  useDiscardChanges,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import {
  invitationHandoff,
  previewStudentAccounts,
  registryQueries,
  useRegistryActions,
} from "../../api";

type Recipient = { person_id: string; first_name: string; last_name: string };
export type IssueRole = "student" | "teacher" | "parent";
function suggestedUsername(row: Recipient) {
  return [row.first_name, row.last_name]
    .join(".")
    .normalize("NFD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9.]/g, "")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 64);
}

function conflictKey(code: string) {
  switch (code) {
    case "username_taken":
    case "duplicate_selection":
      return "registry.usernameTaken";
    case "role_assignment_forbidden":
    case "role_not_delegable":
    case "role_missing":
      return "registry.noStudentRole";
    case "credential_encryption_unavailable":
      return "registry.noEncryption";
    case "email_delivery_unavailable":
      return "registry.noEmail";
    default:
      return "registry.stale";
  }
}

export function IssueAccounts({
  recipients,
  roles = ["student"],
  onClose,
}: {
  recipients: Recipient[];
  roles?: IssueRole[];
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useRegistryActions();
  const [role, chooseRole] = useState<IssueRole | "">(roles.length === 1 ? (roles[0] ?? "") : "");
  const [delivery, setDelivery] = useState<"handoff" | "email">("handoff");
  const [names, setNames] = useState(() => recipients.map(suggestedUsername));
  const [changed, setChanged] = useState(false);
  const review = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      actions.checkSession();
      if (!role || !roles.includes(role)) throw new Error(t("registry.noStudentRole"));
      const people: AccountChoice[] = recipients.map((row, index) => ({
        person_id: row.person_id,
        username: names[index]?.trim().toLowerCase() ?? "",
        role_codes: [role],
        delivery_method: delivery,
      }));
      const preview = await previewStudentAccounts({ people });
      actions.checkSession();
      return { people, preview };
    },
  });
  const issue = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      const current = review.data;
      if (
        !current?.preview.confirmation_available ||
        current.preview.rows.some((row) => row.existing_account)
      )
        throw new Error(t("registry.stale"));
      return actions.issue({ people: current.people, expected_revision: current.preview.revision });
    },
  });
  const busy = review.isPending || issue.isPending;
  const close = useDiscardChanges(changed && !issue.data, busy, onClose);
  const preview = review.data?.preview;
  const ready =
    preview?.confirmation_available && !preview.rows.some((row) => row.existing_account);
  const [detail, setDetail] = useState<AccountIssued>();
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("registry.issue")} />
      <StepProgress
        label={t("registry.issue")}
        current={issue.data ? 2 : preview ? 1 : 0}
        steps={[t("registry.usernames"), t("registry.reviewStep"), t("registry.activation")]}
        completed={[!!preview, !!issue.data, false]}
      />
      {issue.data ? (
        <>
          <p role="status">
            {t(delivery === "handoff" ? "registry.handoffHint" : "registry.sent")}
          </p>
          <ul className="ui-plain-list">
            {issue.data.people.map((row) => {
              const recipient = recipients.find((item) => item.person_id === row.person_id);
              return (
                <RecordRow
                  key={row.person_id}
                  title={
                    recipient ? [recipient.first_name, recipient.last_name].join(" ") : row.username
                  }
                  actions={
                    row.invitation_id && (
                      <Button variant="secondary" onClick={() => setDetail(row)}>
                        {t("registry.invitation")}
                      </Button>
                    )
                  }
                >
                  <ValueText>{row.username}</ValueText>
                  {detail?.person_id === row.person_id && row.invitation_id && (
                    <Invitation
                      key={row.invitation_id}
                      id={row.invitation_id}
                      onClose={() => setDetail(undefined)}
                    />
                  )}
                </RecordRow>
              );
            })}
          </ul>
          <FormActions onSubmit={onClose} submitLabel={t("registry.close")} />
        </>
      ) : (
        <>
          {roles.length > 1 ? (
            <>
              <p>{t("people.issueHint")}</p>
              <ChoiceGroup<IssueRole | "">
                label={t("people.accountRole")}
                showLabel
                disabled={busy || !!ready}
                value={role}
                options={roles.map((value) => ({ value, label: t(`people.${value}` as const) }))}
                onChange={(value) => {
                  chooseRole(value);
                  setChanged(true);
                  review.reset();
                  issue.reset();
                }}
              />
            </>
          ) : role === "student" ? (
            <p>{t("registry.issueHint")}</p>
          ) : (
            role && <p>{t("people.issueAs", { role: t(`people.${role}` as const) })}</p>
          )}
          <ChoiceGroup
            label={t("registry.delivery")}
            value={delivery}
            disabled={busy || !!ready}
            options={[
              { value: "handoff", label: t("registry.handoff") },
              { value: "email", label: t("registry.email") },
            ]}
            onChange={(value) => {
              setDelivery(value);
              setChanged(true);
              review.reset();
              issue.reset();
            }}
          />
          <div className="ui-form-grid">
            {recipients.map((row, index) => {
              const result = preview?.rows.find((item) => item.person_id === row.person_id);
              const conflict = result?.conflicts[0];
              return (
                <Input
                  key={row.person_id}
                  label={[row.first_name, row.last_name].join(" ")}
                  value={names[index] ?? ""}
                  maxLength={64}
                  minLength={3}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={busy || !!ready}
                  required
                  error={
                    result?.existing_account
                      ? t("registry.already_linked")
                      : conflict
                        ? t(conflictKey(conflict))
                        : undefined
                  }
                  onChange={(e) => {
                    const value = e.target.value;
                    setNames((old) => old.map((entry, i) => (i === index ? value : entry)));
                    setChanged(true);
                    review.reset();
                    issue.reset();
                  }}
                />
              );
            })}
          </div>
          {ready && <p role="status">{t("registry.issueReady", { count: recipients.length })}</p>}
          {(issue.error || review.error) && <ErrorState error={issue.error ?? review.error} />}
          <FormActions
            onCancel={close}
            dirty={changed}
            pending={busy}
            onBack={
              ready
                ? () => {
                    review.reset();
                    issue.reset();
                  }
                : undefined
            }
            disabled={
              !role ||
              !names.length ||
              names.some(
                (name) =>
                  !zAccountChoice.shape.username.safeParse(name.trim().toLowerCase()).success,
              )
            }
            submitLabel={t(ready ? "registry.issueConfirm" : "registry.issuePreview")}
            onSubmit={() => (ready ? issue.mutate() : review.mutate())}
          />
        </>
      )}
    </Panel>
  );
}

export function Invitation({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation("school");
  const query = useQuery(registryQueries.invitation(id));
  const actions = useRegistryActions();
  const confirm = useConfirm();
  const revoke = useMutation({
    retry: false,
    mutationFn: (revision: string) => actions.revoke(id, { expected_revision: revision }),
  });
  // kod zustava jen po dobu predani, mimo url a sdilenou cache
  const [token, setToken] = useState("");
  const handoff = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async () => {
      actions.checkSession();
      const result = await invitationHandoff(id);
      actions.checkSession();
      setToken(result.token);
    },
  });
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  const invitation = revoke.data ?? query.data;
  if (invitation.status !== "pending")
    return <p role="status">{t(`registry.invitation.${invitation.status}`)}</p>;
  return (
    <div className="ui-stack">
      <ValueText>
        {t("registry.expires")} <DateText value={invitation.expires_at} includeTime />
      </ValueText>
      {token && (
        <Input
          label={t("registry.code")}
          value={token}
          readOnly
          autoComplete="off"
          onFocus={(e) => e.target.select()}
        />
      )}
      <div className="page-actions">
        {invitation.delivery_method === "handoff" && !token && (
          <Button
            isLoading={handoff.isPending}
            disabled={revoke.isPending}
            onClick={() => handoff.mutate()}
          >
            {t("registry.showCode")}
          </Button>
        )}
        <Button
          variant="secondary"
          disabled={handoff.isPending || revoke.isPending}
          onClick={onClose}
        >
          {t("registry.hide")}
        </Button>
        <Button
          variant="secondary"
          tone="danger"
          isLoading={revoke.isPending}
          disabled={handoff.isPending}
          onClick={() =>
            confirm({
              title: t("registry.revoke"),
              description: t("registry.revokeHint"),
              confirmLabel: t("registry.revoke"),
              destructive: true,
              onConfirm: () => {
                setToken("");
                revoke.mutate(invitation.revision);
              },
            })
          }
        >
          {t("registry.revoke")}
        </Button>
      </div>
      {(revoke.error || handoff.error) && <ErrorState error={revoke.error ?? handoff.error} />}
    </div>
  );
}
