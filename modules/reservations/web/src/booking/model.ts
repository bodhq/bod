import type { SeriesPreview, SeriesPreviewInput } from "@bod/api-client";

import { zReserve, zSeriesPreviewInput } from "@bod/api-client/zod.gen";
import { addDays, localInstant, schoolInstant, schoolTimeZone } from "@bod/core";

export const initialQuantity = zReserve.shape.quantity.parse(undefined);
export const quantityRule = zReserve.shape.quantity.unwrap().unwrap();
export const repeatRule = zSeriesPreviewInput.shape.repeat_count;
export const purposeLimit = zReserve.shape.purpose.maxLength ?? undefined;

export function matchesSeries(input: SeriesPreviewInput, preview: SeriesPreview) {
  const excluded = new Set(input.excluded_dates);
  if (
    preview.resource_id !== input.resource_id ||
    preview.timezone !== input.timezone ||
    input.timezone !== schoolTimeZone() ||
    preview.quantity !== input.quantity ||
    preview.purpose !== input.purpose ||
    preview.entries.length !== input.repeat_count ||
    preview.excluded_count !== excluded.size ||
    preview.created_count !== input.repeat_count - excluded.size ||
    (preview.confirmation_available &&
      (!preview.preview_revision || preview.blockers.length || !preview.created_count))
  )
    return false;

  // Weekly appointments follow the school clock, including daylight saving changes.
  const start = localInstant(input.starts_at);
  const end = localInstant(input.ends_at);
  const shift = (value: string, week: number) =>
    addDays(value.slice(0, 10), week * 7) + value.slice(10);
  return preview.entries.every((entry, week) => {
    const from = shift(start, week);
    if (entry.position !== week || entry.local_date !== from.slice(0, 10)) return false;
    if (excluded.has(entry.local_date)) return entry.status === "excluded";
    if (entry.status === "excluded") return false;
    if (entry.status !== "available") return !preview.confirmation_available;
    return (
      !!entry.starts_at &&
      !!entry.ends_at &&
      localInstant(entry.starts_at) === from &&
      localInstant(entry.ends_at) === shift(end, week) &&
      entry.verified &&
      entry.available_quantity !== null &&
      entry.available_quantity >= preview.quantity
    );
  });
}

export function bookingInterval(from: string, to: string) {
  if (!from || !to) return null;
  try {
    const starts_at = schoolInstant(from);
    const ends_at = schoolInstant(to);
    const duration = Date.parse(ends_at) - Date.parse(starts_at);
    return duration > 0 && duration <= 31 * 86400000 ? { starts_at, ends_at } : null;
  } catch {
    return null;
  }
}

export const reservationReasonKeys = {
  reservation_occupancy: "booking.reasonReservations",
  room_unavailable: "booking.reasonRoomUnavailable",
  teaching_occupancy: "booking.reasonTeaching",
  occupancy_unverified: "booking.reasonUnverified",
  resource_inactive: "booking.reasonInactive",
  room_inactive: "booking.reasonRoomInactive",
  quantity_unavailable: "booking.reasonQuantity",
  local_time_ambiguous_or_nonexistent: "booking.reasonLocalTime",
} as const;
