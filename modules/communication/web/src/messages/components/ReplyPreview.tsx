import type { Draft } from "./ChatSession";

import { useTranslation } from "@bod/core";
import { Reply } from "lucide-react";

import { eventLabel } from "../../references/event-label";

// stejna citace v editoru i ve vlakne, bez obsahu odstranene zpravy
export function ReplyPreview({
  author,
  message,
}: {
  author: string;
  message?: Draft["reply"] & { deleted_at?: string | null };
}) {
  const { t } = useTranslation("communication");
  const event = eventLabel(message);
  const text = !message
    ? t("workspace.openOriginal")
    : message.deleted_at
      ? t("removedMessage")
      : event
        ? t(event)
        : message.body || t("workspace.attachmentOnly");
  return (
    <>
      <Reply size={16} aria-hidden="true" />
      <span className="communication-reply-context">
        <strong>{author}</strong>
        <span>{text}</span>
      </span>
    </>
  );
}
