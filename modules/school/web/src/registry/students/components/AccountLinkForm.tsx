import type { RegistryStudentRead, StudentAccount } from "@bod/api-client";

import { CommandForm, Textarea, useTranslation, ValueText } from "@bod/core";
import { useState } from "react";

import { schoolLimits as limits } from "../../../limits";
import { useRegistryActions } from "../../api";
import { AccountChoices } from "../../reconciliation/components/AccountChoices";

export function AccountLinkForm({
  row,
  onClose,
}: {
  row: RegistryStudentRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useRegistryActions();
  const unlinking = !!row.linked_user_id;
  const existing = !unlinking ? row.account_id : null;
  const title = t(
    unlinking ? "registry.unlink" : existing ? "registry.restoreLink" : "registry.link",
  );
  const [account, setAccount] = useState<StudentAccount | null>(null);
  const [reason, setReason] = useState("");
  return (
    <CommandForm
      title={title}
      submitLabel={title}
      values={{ account: account?.account_id, reason }}
      onClose={onClose}
      submitTone={unlinking ? "danger" : undefined}
      disabled={!row.revision || !reason.trim() || (!unlinking && !account && !existing)}
      onSubmit={() =>
        actions.link(row.id, {
          expected_revision: row.revision ?? "",
          linked_user_id: unlinking ? null : (existing ?? account?.account_id ?? null),
          reason: reason.trim(),
        })
      }
    >
      <p>
        {t(
          unlinking
            ? "registry.unlinkHint"
            : existing
              ? "registry.restoreHint"
              : "registry.linkHint",
        )}
      </p>
      <ValueText>
        {row.first_name} {row.last_name}
      </ValueText>
      {!unlinking && !existing && (
        <>
          {account && (
            <ValueText>
              {[account.first_name, account.last_name].filter(Boolean).join(" ")} {account.username}
            </ValueText>
          )}
          <AccountChoices
            limit={1}
            selected={account ? [account.account_id] : []}
            onSelect={(value, checked) => setAccount(checked ? value : null)}
          />
        </>
      )}
      <Textarea
        required
        label={t("registry.reason")}
        maxLength={limits.linkReason}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <p>{t("registry.reasonHint")}</p>
    </CommandForm>
  );
}
