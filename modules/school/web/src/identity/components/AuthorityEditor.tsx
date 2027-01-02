import type { AccessGrantRead, AuthorityCommand } from "@bod/api-client";

import {
  Button,
  CancelButton,
  Checkbox,
  ChoiceGroup,
  DatePicker,
  Stack,
  today,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { type Field, records } from "../api";
import { useIdentityCommand } from "../hooks/useIdentityCommand";
import { CommandError } from "./RecordFields";

export function AuthorityEditor({ grant }: { grant: AccessGrantRead }) {
  const can = usePermissions();
  if (
    !can("school.identity.verify") ||
    grant.revoked_at ||
    grant.legacy ||
    !["authorized_contact", "legal_guardian"].includes(grant.relationship)
  )
    return null;
  return (
    <AuthorityForm key={`${grant.id}:${grant.revision}:${grant.relationship}`} grant={grant} />
  );
}

function AuthorityForm({ grant }: { grant: AccessGrantRead }) {
  const { t } = useTranslation("school");
  const [open, edit] = useState(false);
  const [field, choose] = useState<Field>("national_id");
  const [until, date] = useState("");
  const [proposal, allow] = useState(false);
  const [checked, check] = useState(false);
  const [saved, notice] = useState(false);
  const command = useIdentityCommand();
  const evidence =
    grant.relationship === "legal_guardian" ? "legal_guardianship" : "special_mandate";
  if (!open)
    return (
      <>
        {saved && <p role="status">{t("correction.saved")}</p>}
        <Button
          variant="secondary"
          onClick={() => {
            edit(true);
            notice(false);
            check(false);
            allow(false);
            date("");
            command.reset();
          }}
        >
          {t("correction.authority")}
        </Button>
      </>
    );
  const ending = until === today();
  return (
    <Stack>
      <ChoiceGroup
        label={t("correction.field")}
        value={field}
        onChange={(value) => {
          choose(value as Field);
          check(false);
        }}
        options={[
          { value: "national_id", label: t("identity.number") },
          { value: "legal_name", label: t("correction.legal_name") },
        ]}
      />
      <DatePicker
        label={t("correction.until")}
        min={today()}
        value={until}
        required
        onChange={(value) => {
          date(value);
          check(false);
        }}
      />
      <p>{t("correction.endHint")}</p>
      {!ending && (
        <Checkbox
          label={t("correction.allow")}
          checked={proposal}
          onChange={(e) => allow(e.target.checked)}
        />
      )}
      <Checkbox
        label={t(
          ending
            ? "correction.end"
            : evidence === "legal_guardianship"
              ? "correction.guardian"
              : "correction.mandate",
        )}
        checked={checked}
        onChange={(e) => check(e.target.checked)}
      />
      <CommandError error={command.error} />
      <div className="page-actions">
        <CancelButton disabled={command.isPending} onClick={() => edit(false)}>
          {t("correction.cancel")}
        </CancelButton>
        <Button
          disabled={!until || !checked || command.isPending}
          tone={ending ? "danger" : undefined}
          onClick={() =>
            command.send<Omit<AuthorityCommand, "command_id">>(
              { field, evidence, valid_until: until, can_propose: !ending && proposal },
              (body) => records.attest(grant.id, body),
              () => {
                notice(true);
                edit(false);
              },
            )
          }
        >
          {t(ending ? "correction.terminate" : "correction.save")}
        </Button>
      </div>
    </Stack>
  );
}
