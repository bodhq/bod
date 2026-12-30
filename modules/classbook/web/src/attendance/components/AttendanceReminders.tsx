import type { AttendanceReviewRead, ReminderRead } from "@bod/api-client";

import {
  Button,
  DateText,
  Dialog,
  dateLabel,
  ErrorState,
  LoadingState,
  RecordRow,
  Stack,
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
  onClose,
}: {
  record: AttendanceReviewRead;
  student: string;
  locked: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("classbook");
  const { recipients, pending, error, send } = useAttendanceReminders(record.id);
  const title = t("deadline.forLesson", {
    subject: record.subject_name,
    date: dateLabel(record.starts_at, true),
  });
  return (
    <Dialog
      open
      title={t("deadline.remind")}
      description={[student, record.subject_name, dateLabel(record.starts_at, true)].join(", ")}
      onClose={() => {
        if (!pending) onClose();
      }}
      busy={pending}
      initialFocus="title"
      showCancel
    >
      <Stack spacing="compact">
        {recipients.error ? (
          <ErrorState error={recipients.error} onRetry={recipients.refetch} />
        ) : !recipients.data ? (
          <LoadingState layout="inline" />
        ) : !recipients.data.length ? (
          <p>{t("deadline.noRecipients")}</p>
        ) : (
          <ul className="ui-plain-list">
            {recipients.data.map((row) => (
              <Recipient
                key={row.recipient_id}
                row={row}
                lesson={title}
                student={student}
                disabled={locked || pending || recipients.isFetching}
                send={send}
              />
            ))}
          </ul>
        )}
        {error && <ErrorState error={error} />}
      </Stack>
    </Dialog>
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
    <RecordRow
      title={account?.name ?? name}
      metadata={
        <ValueGroup>
          {account && <span>{account.username}</span>}
          {row.sent_at ? (
            <DateText value={row.sent_at} includeTime label={t("deadline.sent")} />
          ) : (
            t("deadline.unsent")
          )}
          {row.read_at && <DateText value={row.read_at} includeTime label={t("deadline.read")} />}
        </ValueGroup>
      }
      actions={
        <Button
          type="button"
          aria-label={[label, name].join(", ")}
          variant="secondary"
          disabled={disabled}
          onClick={() =>
            confirm({
              title: label,
              description: t("deadline.confirm", { student, lesson, name }),
              confirmLabel: label,
              feedback: "sent",
              onConfirm: () => send(row.recipient_id),
            })
          }
        >
          {label}
        </Button>
      }
    />
  );
}
