import type { EventRead } from "@bod/api-client";

import { zCreateEvent } from "@bod/api-client/zod.gen";
import { addDays, localInstant } from "@bod/core";

const schema = zCreateEvent.shape;
export const eventLimits = {
  title: schema.title.maxLength ?? undefined,
  description: schema.description.unwrap().unwrap().maxLength ?? undefined,
  location: schema.location.unwrap().unwrap().maxLength ?? undefined,
  groups: schema.target_group_ids.toJSONSchema().maxItems,
};

export function eventDraft(event?: EventRead, initialDay = "") {
  return {
    title: event?.title ?? "",
    description: event?.description ?? "",
    starts_at: event ? localInstant(event.starts_at) : initialDay ? `${initialDay}T00:00` : "",
    ends_at: event
      ? localInstant(event.ends_at)
      : initialDay
        ? `${addDays(initialDay, 1)}T00:00`
        : "",
    all_day: event?.all_day ?? (initialDay ? true : schema.all_day.parse(undefined)),
    location: event?.location ?? "",
    target_group_ids: event?.target_group_ids ?? [],
    status: event?.status ?? "active",
    publish: schema.publish.parse(undefined),
  };
}

export type EventDraft = ReturnType<typeof eventDraft>;
const fields = [
  "title",
  "description",
  "location",
  "status",
  "target_group_ids",
  "period",
] as const;
export type Field = (typeof fields)[number];
export type Decisions = Partial<Record<Field, "local" | "current">>;

function value(draft: EventDraft, field: Field) {
  if (field === "period") return JSON.stringify([draft.starts_at, draft.ends_at, draft.all_day]);
  if (field === "target_group_ids") return JSON.stringify([...draft.target_group_ids].sort());
  return draft[field];
}

export function compareEvent(
  original: EventRead,
  local: EventDraft,
  current: EventRead,
  decisions: Decisions,
) {
  const base = eventDraft(original),
    latest = eventDraft(current),
    merged = { ...local };
  const differences = fields
    .filter(
      (field) =>
        value(latest, field) !== value(base, field) && value(latest, field) !== value(local, field),
    )
    .map((field) => {
      const selected =
        decisions[field] ?? (value(local, field) === value(base, field) ? "current" : undefined);
      if (selected === "current") {
        if (field === "period") {
          merged.starts_at = latest.starts_at;
          merged.ends_at = latest.ends_at;
          merged.all_day = latest.all_day;
        } else Object.assign(merged, { [field]: latest[field] });
      }
      return { field, selected };
    });
  return { differences, latest, merged };
}
