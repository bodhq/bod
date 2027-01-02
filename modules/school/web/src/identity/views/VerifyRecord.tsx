import type {
  CorrectionRead,
  DecideCorrectionWritable,
  SchoolField,
  VerifiedValueWritable,
} from "@bod/api-client";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  DatePicker,
  DateText,
  Dialog,
  DialogActions,
  ErrorState,
  LoadingState,
  Select,
  Stack,
  useDiscardChanges,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { type Field, records } from "../api";
import {
  CommandError,
  complete,
  emptyValue,
  RecordSummary,
  RequestSummary,
  ValueEditor,
} from "../components/RecordFields";
import { RevealValue } from "../components/RevealValue";
import { useIdentityCommand } from "../hooks/useIdentityCommand";

type Props = {
  student: string;
  name: string;
  field: Field;
  item?: CorrectionRead;
  close: () => void;
};

// pro kontrolu konkretniho zaznamu, seznam oprav ponech v CorrectionQueue.
export function VerifyRecord(props: Props) {
  const { t } = useTranslation("school");
  const query = useQuery(records.school(props.student, props.field));
  if (query.data && !query.isError) {
    // Oprávnění žadatele se může změnit i bez změny ověřovaného údaje.
    const { student, field, item } = props;
    const key = JSON.stringify([
      student,
      field,
      query.data.revision,
      item?.id,
      item?.revision,
      item?.record_revision,
      item?.authority_valid,
    ]);
    return <Decision key={key} {...props} record={query.data} />;
  }
  return (
    <Dialog
      showCancel
      open
      title={props.name}
      description={t(`correction.${props.field}`)}
      onClose={props.close}
      size="wide"
    >
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <LoadingState />
      )}
    </Dialog>
  );
}

const reasons = {
  approve: ["verified"],
  needs_information: ["document_required", "visit_school"],
  reject: ["incorrect_proposal", "already_correct", "authority_changed"],
} as const;

function Decision({ student, item, field, record, close, name }: Props & { record: SchoolField }) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const command = useIdentityCommand();
  const restricted = item && !item.authority_valid;
  const stale = !!item && item.record_revision !== record.revision;
  const [action, choose] = useState<DecideCorrectionWritable["action"]>(
    restricted || stale ? "reject" : "approve",
  );
  const [reason, select] = useState<DecideCorrectionWritable["reason"]>(
    restricted ? "authority_changed" : stale ? "already_correct" : "verified",
  );
  const [data, set] = useState(() => emptyValue(field));
  const [source, pick] = useState<VerifiedValueWritable["source"]>("official_document");
  const [until, date] = useState("");
  const [verified, confirm] = useState(false);
  const reveal = can("school.identity.reveal");
  const approving = action === "approve";
  const valid = !approving || (!restricted && !stale && complete(data) && verified);
  const save = () => {
    const value = {
      data,
      source,
      valid_until: until || null,
    };
    if (item)
      command.send(
        {
          expected_revision: item.revision,
          action,
          reason,
          verified: approving ? value : undefined,
        },
        (body) => records.decide(item.id, body),
        close,
      );
    else
      command.send(
        { expected_revision: record.revision, verified: value },
        (body) => records.verify(student, field, body),
        close,
      );
  };
  const cancel = useDiscardChanges(
    action !== "approve" ||
      verified ||
      !!until ||
      source !== "official_document" ||
      JSON.stringify(data) !== JSON.stringify(emptyValue(field)),
    command.isPending,
    close,
  );
  return (
    <Dialog
      open
      showCancel
      size="wide"
      title={name}
      description={t(`correction.${field}`)}
      busy={command.isPending}
      onClose={cancel}
    >
      <Stack>
        <RecordSummary record={record} />
        {record.verified_at && (
          <p>
            {t("correction.checked")} <DateText value={record.verified_at} includeTime />
          </p>
        )}
        {reveal && !record.verification_required && record.kind !== "unassigned" && (
          <RevealValue student={student} field={field} />
        )}
        {item && (
          <>
            <RequestSummary item={item} />
            {restricted ? (
              <p role="alert">{t("correction.reason.authority_changed")}</p>
            ) : (
              <>
                {stale && <p role="alert">{t("correction.stale")}</p>}
                {reveal && item.has_proposal && (
                  <RevealValue student={student} field={field} proposal={item.id} />
                )}
                <ChoiceGroup
                  label={t("correction.action")}
                  value={action}
                  options={(["approve", "needs_information", "reject"] as const)
                    .filter((key) => !stale || key !== "approve")
                    .map((value) => ({ value, label: t(`correction.${value}`) }))}
                  onChange={(value) => {
                    const next = value as typeof action;
                    choose(next);
                    select(reasons[next][0]);
                    confirm(false);
                  }}
                />
                {!approving && (
                  <Select
                    label={t("correction.reasonLabel")}
                    value={reason}
                    onValueChange={(value) => select(value as typeof reason)}
                  >
                    {reasons[action].map((key) => (
                      <option key={key} value={key}>
                        {t(`correction.reason.${key}`)}
                      </option>
                    ))}
                  </Select>
                )}
              </>
            )}
          </>
        )}
        {approving && (
          <>
            <ValueEditor
              field={field}
              value={data}
              onChange={(value) => {
                set(value);
                confirm(false);
              }}
            />
            <Select
              label={t("correction.source")}
              value={source}
              onValueChange={(value) => pick(value as typeof source)}
            >
              <option value="official_document">{t("correction.document")}</option>
              <option value="official_register">{t("correction.register")}</option>
              <option value="school_verification">{t("correction.school")}</option>
            </Select>
            <DatePicker label={t("correction.untilOptional")} value={until} onChange={date} />
            <Checkbox
              label={t("correction.confirm")}
              checked={verified}
              onChange={(e) => confirm(e.target.checked)}
            />
          </>
        )}
        <CommandError error={command.error} />
      </Stack>
      <DialogActions>
        <Button
          tone={action === "reject" ? "danger" : undefined}
          disabled={!valid || command.isPending}
          onClick={save}
        >
          {t(item ? `correction.${action}` : "correction.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
