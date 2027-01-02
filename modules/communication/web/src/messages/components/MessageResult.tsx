import type { MessageView, ReferenceCard } from "@bod/api-client";
import type { ReactNode } from "react";

import { DateText, NavigationButton, SelectionButton, useRouter, useTranslation } from "@bod/core";
import { ArrowUpRight } from "lucide-react";

import {
  RecordPreview,
  useReferenceTarget,
  useReferenceTypes,
} from "../../references/components/ReferenceCards";
import { SourceDetails } from "../../references/components/SourceDetails";
import { eventLabel } from "../../references/event-label";
import { recordIcons } from "../../references/record-icons";

function excerpt(body: string, term: string) {
  if (!term) return body;
  const index = body.toLowerCase().indexOf(term.toLowerCase());
  if (index < 0) return body;
  const start = Math.max(0, index - 32);
  return (
    <>
      {start > 0 && "…"}
      {body.slice(start, index)}
      <mark>{body.slice(index, index + term.length)}</mark>
      {body.slice(index + term.length)}
    </>
  );
}

// pro nalezenou zpravu s cestou do vlakna, pro hledani pouzij MessageFinder.
export function MessageResult({
  term = "",
  message,
  card,
  heading,
  date,
  sender,
  leading,
  actions,
  selected,
  onOpen,
}: {
  term?: string;
  message: Pick<
    MessageView,
    "body" | "deleted_at" | "kind" | "event_code" | "system_event_pristine"
  >;
  card?: ReferenceCard;
  heading: string;
  date: string;
  sender?: string;
  leading?: ReactNode;
  actions?: ReactNode;
  selected: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation("communication");
  const router = useRouter();
  const labels = useReferenceTypes();
  const reference = !message.deleted_at && card?.available ? card : undefined;
  const target = useReferenceTarget(reference);
  const type = reference?.source_type;
  const Icon = type && recordIcons[type];
  const event = eventLabel(message);
  const record = type && (reference?.display_title || reference?.title || labels[type]);
  return (
    <div className="communication-person-row communication-search-result">
      <SelectionButton variant="quiet" selected={selected} onClick={onOpen}>
        {leading}
        <span className="communication-conversation-copy">
          <span className="communication-conversation-heading">
            <strong>{heading}</strong>
          </span>
          {type && Icon ? (
            <span className="communication-result-record">
              <RecordPreview card={reference}>
                <Icon size={16} aria-hidden="true" />
                <span className="communication-pin-body">
                  {message.kind === "system_post" && !event && (
                    <span>{excerpt(message.body, term)} </span>
                  )}
                  <small>{event ? t(event) : labels[type]} </small>
                  {record}
                  <SourceDetails title={record ?? ""} context={reference.context} />
                </span>
              </RecordPreview>
            </span>
          ) : (
            <span className="communication-pin-body">
              {message.deleted_at
                ? t("removedMessage")
                : event
                  ? t(event)
                  : message.body
                    ? excerpt(message.body, term)
                    : t("workspace.attachmentOnly")}
            </span>
          )}
          <small className="communication-result-meta">
            {sender && sender !== heading && <span>{sender}</span>}
            <DateText value={date} includeTime />
          </small>
        </span>
      </SelectionButton>
      {(target || actions) && (
        <div className="communication-result-actions">
          {target && (
            <NavigationButton
              title={t("references.openRecord")}
              aria-label={t("chat.openRecord", { name: record || heading })}
              onClick={() => router.push(target)}
            >
              <ArrowUpRight size={18} />
            </NavigationButton>
          )}
          {actions}
        </div>
      )}
    </div>
  );
}
