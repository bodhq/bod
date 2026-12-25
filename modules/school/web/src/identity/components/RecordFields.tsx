import type { CorrectionRead, FieldRead, IdentityValueWritable } from "@bod/api-client";
import type { Field } from "../api";

import { ChoiceGroup, DateText, Input, useTranslation, ValueText } from "@bod/core";

import {
  PersonalIdField,
  validPersonalId,
} from "../../administration/collections/components/PersonalIdField";

export function emptyValue(field: Field): IdentityValueWritable {
  return { kind: field === "legal_name" ? "legal_name" : "assigned", value: "" };
}
export function complete(value: IdentityValueWritable) {
  if (value.kind === "unassigned") return true;
  const input = value.value?.trim() ?? "";
  return value.kind === "legal_name" ? /^[^\d\p{Cc}]{1,300}$/u.test(input) : validPersonalId(input);
}
// pro upravu jednoho udaje podle typu, pro citlive hodnoty respektuj opravneni.
export function ValueEditor({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: IdentityValueWritable;
  onChange: (value: IdentityValueWritable) => void;
}) {
  const { t } = useTranslation("school");
  if (field === "legal_name")
    return (
      <Input
        autoComplete="off"
        maxLength={300}
        required
        label={t("correction.legal_name")}
        value={value.value ?? ""}
        onChange={(e) => onChange({ kind: "legal_name", value: e.target.value })}
      />
    );
  return (
    <>
      <ChoiceGroup
        label={t("identity.number")}
        value={value.kind === "unassigned" ? "none" : "number"}
        options={[
          { value: "number", label: t("correction.number") },
          { value: "none", label: t("correction.unassigned") },
        ]}
        onChange={(kind) => onChange(kind === "none" ? { kind: "unassigned" } : emptyValue(field))}
      />
      {value.kind !== "unassigned" && (
        <PersonalIdField
          value={value.value ?? ""}
          onChange={(text) =>
            onChange({ kind: /[XY]/.test(text) ? "substitute" : "assigned", value: text })
          }
        />
      )}
    </>
  );
}

// pro strucne shrnuti jednoho zaznamu, pro upravu pouzij formular.
export function RecordSummary({ record }: { record: FieldRead }) {
  const { t } = useTranslation("school");
  return (
    <div className="ui-stack">
      <strong>
        {!record.can_check
          ? t("correction.restricted")
          : record.reason
            ? t(`correction.${record.reason}`)
            : record.kind === "unassigned"
              ? t("correction.unassigned")
              : (record.masked_value ?? t("identity.hidden"))}
      </strong>
      {record.can_check && record.source && (
        <p>
          <strong>{t("correction.source")}</strong>{" "}
          {record.source === "official_document"
            ? t("correction.document")
            : record.source === "official_register"
              ? t("correction.register")
              : t("correction.school")}
        </p>
      )}
      {record.valid_from && (
        <p>
          {t("correction.since")} <DateText value={record.valid_from} />
        </p>
      )}
      {record.valid_until && (
        <p>
          {t("correction.until")} <DateText value={record.valid_until} />
        </p>
      )}
    </div>
  );
}
// pro shrnuti zadosti, hodnoty puvodniho zaznamu zobraz oddelene.
export function RequestSummary({ item }: { item: CorrectionRead }) {
  const { t } = useTranslation("school");
  return (
    <>
      <p>
        <ValueText emphasis>{t(`correction.status.${item.status}`)}</ValueText>
        {item.reason && item.reason !== item.status && (
          <span> {t(`correction.reason.${item.reason}`)}</span>
        )}
      </p>
      <p>
        {t("correction.sent")} <DateText value={item.submitted_at} includeTime />
      </p>
      {item.has_proposal && (
        <p>
          {t("correction.proposalUntil")} <DateText value={item.expires_at} includeTime />
        </p>
      )}
    </>
  );
}
export function isOpen(item: CorrectionRead) {
  return item.status === "submitted" || item.status === "needs_information";
}
// pri selhani prikazu, zachovej rozepsana data k oprave.
export function CommandError({ error }: { error: unknown }) {
  const { t } = useTranslation("school");
  if (!error) return null;
  const reason = typeof error === "object" && "reason" in error ? error.reason : null;
  const message =
    reason === "identity_authority_invalid" ||
    reason === "identity_authority_changed" ||
    reason === "identity_contact_school"
      ? "contact"
      : reason === "identity_interval_invalid"
        ? "interval"
        : reason === "identity_report_conflict"
          ? "report_conflict"
          : reason === "stale_revision" ||
              reason === "identity_request_closed" ||
              reason === "identity_draft_unavailable"
            ? "refresh"
            : "failed";
  return <p role="alert">{t(`correction.${message}`)}</p>;
}
