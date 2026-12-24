import { zCreateEvent } from "@bod/api-client/zod.gen";
import { expect, it } from "vitest";

import { eventDraft } from "../../../../modules/calendar/web/src/events/event-draft";

it("uses the creation contract and starts without recipients", () => {
  const draft = eventDraft();
  expect(draft.publish).toBe(zCreateEvent.shape.publish.parse(undefined));
  expect(draft.all_day).toBe(zCreateEvent.shape.all_day.parse(undefined));
  expect(draft.target_group_ids).toEqual([]);
});

it("uses an exclusive end for an all-day selection across year boundaries", () => {
  expect(eventDraft(undefined, "2026-12-31")).toMatchObject({
    all_day: true,
    starts_at: "2026-12-31T00:00",
    ends_at: "2027-01-01T00:00",
  });
});
