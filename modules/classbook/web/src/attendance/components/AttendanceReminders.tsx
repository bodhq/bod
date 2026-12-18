import type { AttendanceReviewRead, ReminderRead } from "@bod/api-client";

import {
  Button,
  DateText,
  DetailSection,
  dateLabel,
  ErrorState,
  LoadingState,
  useAccountIdentity,
  useConfirm,
  useTranslation,
  ValueGroup,
} from "@bod/core";

import { useAttendanceReminders } from "../api";

export function AttendanceReminders({
  record,
  student,
  locked,
}: {
  record: AttendanceReviewRead;
  student: string;
  locked: boolean;
}) {
  const { t } = useTranslation("classbook");
  const { recipients, pending, error, send } = useAttendanceReminders(record.id);
  const title = t("deadline.forLesson", {
    subject: record.subject_name,
    date: dateLabel(record.starts_at, true),
  });
  return (
    <DetailSection title={title}>
      {recipients.error ? (
        <ErrorState error={recipients.error} onRetry={recipients.refetch} />
      ) : !recipients.data ? (
        <LoadingState layout="inline" />
      ) : !recipients.data.length ? (
        <p>{t("deadline.noRecipients")}</p>
      ) : (
        recipients.data.map((row) => (
          <Recipient
            key={row.recipient_id}
            row={row}
            lesson={title}
            student={student}
            disabled={locked || pending || recipients.isFetching}
            send={send}
          />
        ))
      )}
      {error && <ErrorState error={error} />}
    </DetailSection>
  );
}

function Recipient({
  row,
  lesson,
  student,
  disabled,
  send,
}: {
  row: ReminderRead;
  lesson: string;
  student: string;
  disabled: boolean;
  send: (id: string) => Promise<void>;
}) {
  const { t } = useTranslation("classbook");
  const confirm = useConfirm();
  const account = useAccountIdentity(row.recipient_id);
  const name = account
    ? `${account.name} (@${account.username})`
    : t("deadline.account", { id: row.recipient_id.slice(-8) });
  const label = t(row.sent_at ? "deadline.resend" : "deadline.send");
  return (
    <div className="ui-stack" data-compact="true">
      <ValueGroup>
        <strong>{name}</strong>
        {row.sent_at ? (
          <DateText value={row.sent_at} includeTime label={t("deadline.sent")} />
        ) : (
          t("deadline.unsent")
        )}
        {row.read_at && <DateText value={row.read_at} includeTime label={t("deadline.read")} />}
      </ValueGroup>
      <div>
        <Button
          type="button"
          variant="secondary"
          disabled={disabled}
          onClick={() =>
            confirm({
              title: label,
              description: t("deadline.confirm", { student, lesson, name }),
              confirmLabel: label,
              onConfirm: () => send(row.recipient_id),
            })
          }
        >
          {label}
        </Button>
      </div>
    </div>
  );
}
