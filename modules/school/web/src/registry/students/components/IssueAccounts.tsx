import type { AccountChoice, AccountIssued } from "@bod/api-client";

import { zAccountChoice } from "@bod/api-client/zod.gen";
import {
  Button,
  Checkbox,
  ChoiceGroup,
  DateText,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  RecordRow,
  Select,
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

type Recipient = { username?: string; person_id: string; first_name: string; last_name: string };
export type IssueRole = string;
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
    case "account_invitation_contact_changed":
      return "correction.addressChanged";
    case "account_username_mismatch":
      return "correction.username";
    case "email_delivery_unavailable":
      return "registry.noEmail";
    default:
      return "registry.stale";
  }
}

// pro vydani uctu vybranym osobam, pred potvrzenim zkontroluj rozsah.
export function IssueAccounts({
  recipients,
  reactivate = false,
  roles = ["student"],
  onClose,
}: {
  recipients: Recipient[];
  reactivate?: boolean;
  roles?: IssueRole[];
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useRegistryActions();
  const roleName = (value: string) =>
    value === "student" ||
    value === "teacher" ||
    value === "parent" ||
    value === "employee" ||
    value === "contact"
      ? t(`people.${value}` as const)
      : value;
  const [role, chooseRole] = useState<IssueRole | "">(roles.length === 1 ? (roles[0] ?? "") : "");
  const [delivery, setDelivery] = useState<"handoff" | "email">("handoff");
  const [names, setNames] = useState(() =>
    recipients.map((row) => row.username ?? (reactivate ? "" : suggestedUsername(row))),
  );
  const [checked, verify] = useState(false);
  const [changed, setChanged] = useState(false);
  const review = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      actions.checkSession();
      if (!reactivate && (!role || !roles.includes(role)))
        throw new Error(t("registry.noStudentRole"));
      const people: AccountChoice[] = recipients.map((row, index) => ({
        person_id: row.person_id,
        username: names[index]?.trim().toLowerCase() ?? "",
        role_codes: reactivate ? [] : [role],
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
        (reactivate && !checked) ||
        current.preview.rows.some((row) => row.existing_account !== reactivate)
      )
        throw new Error(t("registry.stale"));
      return actions.issue({ people: current.people, expected_revision: current.preview.revision });
    },
  });
  const busy = review.isPending || issue.isPending;
  const close = useDiscardChanges(changed && !issue.data, busy, onClose);
  const preview = review.data?.preview;
  const ready =
    preview?.confirmation_available &&
    !preview.rows.some((row) => row.existing_account !== reactivate);
  const [detail, setDetail] = useState<AccountIssued>();
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t(reactivate ? "correction.reissue" : "registry.issue")} />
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
          {reactivate ? null : roles.length > 1 ? (
            <>
              <p>{t("people.issueHint")}</p>
              <Select
                searchable
                label={t("people.accountRole")}
                disabled={busy || !!ready}
                value={role}
                onValueChange={(value) => {
                  chooseRole(value);
                  setChanged(true);
                  review.reset();
                  issue.reset();
                }}
              >
                <option value="">{t("people.accountRole")}</option>
                {roles.map((code) => (
                  <option key={code} value={code}>
                    {roleName(code)}
                  </option>
                ))}
              </Select>
            </>
          ) : role === "student" ? (
            <p>{t("registry.issueHint")}</p>
          ) : (
            role && <p>{t("people.issueAs", { role: roleName(role) })}</p>
          )}
          {reactivate ? (
            <p>{t("correction.activation")}</p>
          ) : (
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
          )}
          <div className="ui-form-grid">
            {recipients.map((row, index) => {
              const result = preview?.rows.find((item) => item.person_id === row.person_id);
              const conflict = result?.conflicts[0];
              return (
                <Input
                  key={row.person_id}
                  label={[row.first_name, row.last_name].join(" ")}
                  value={names[index] ?? ""}
                  description={
                    result?.masked_target
                      ? t(
                          result.address_source === "request"
                            ? "correction.overrideAddress"
                            : "correction.address",
                          { address: result.masked_target },
                        )
                      : reactivate
                        ? t("correction.username")
                        : undefined
                  }
                  maxLength={64}
                  minLength={3}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={busy || !!ready}
                  required
                  error={
                    result && result.existing_account !== reactivate
                      ? t("registry.already_linked")
                      : conflict
                        ? t(conflictKey(conflict))
                        : undefined
                  }
                  onChange={(e) => {
                    const value = e.target.value;
                    setNames((old) => old.map((entry, i) => (i === index ? value : entry)));
                    setChanged(true);
                    verify(false);
                    review.reset();
                    issue.reset();
                  }}
                />
              );
            })}
          </div>
          {reactivate && ready && (
            <Checkbox
              label={t("correction.recipient")}
              checked={checked}
              onChange={(event) => verify(event.target.checked)}
            />
          )}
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
              (reactivate && !!ready && !checked) ||
              (!role && !reactivate) ||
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

// pro pozvanku k uctu, nezamenuj ji za aktivni prihlaseni.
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
