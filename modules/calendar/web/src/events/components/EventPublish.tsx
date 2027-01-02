import type { EventRead } from "@bod/api-client";

import {
  CommandForm,
  DetailList,
  ErrorState,
  LoadingState,
  requireValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { audienceQuery } from "../api";
import { useEventActions } from "../hooks/useEvents";

export function EventPublish({
  event,
  onClose,
  onPublished,
}: {
  event: EventRead;
  onClose: () => void;
  onPublished: () => void;
}) {
  const { t } = useTranslation("calendar");
  const actions = useEventActions();
  const query = useQuery(
    audienceQuery(event.id, {
      target_group_ids: event.target_group_ids,
      starts_at: event.starts_at,
      timezone: event.timezone,
    }),
  );
  const stale = query.data?.event_revision !== event.revision;
  return (
    <CommandForm
      feedback="published"
      recoverable
      title={t("events.publish")}
      submitLabel={t("events.publish")}
      values={event.id}
      onClose={onClose}
      onSaved={onPublished}
      disabled={!query.isSuccess || query.isFetching || stale || event.status !== "draft"}
      onSubmit={() =>
        actions.publish(event.id, {
          expected_revision: event.revision,
          audience_revision: requireValue(query.data).audience_revision,
        })
      }
    >
      <p>{event.title}</p>
      <p>{t("events.publishHint")}</p>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        query.data && (
          <>
            <DetailList
              items={[
                {
                  key: "recipients",
                  label: t("events.recipients"),
                  value: query.data.recipient_ids.length,
                },
              ]}
            />
            {stale && <p role="alert">{t("events.stale")}</p>}
          </>
        )
      )}
    </CommandForm>
  );
}
