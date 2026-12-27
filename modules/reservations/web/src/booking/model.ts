import { zReserve, zSeriesPreviewInput } from "@bod/api-client/zod.gen";
import { schoolInstant } from "@bod/core";

export const initialQuantity = zReserve.shape.quantity.parse(undefined);
export const quantityRule = zReserve.shape.quantity.unwrap().unwrap();
export const repeatRule = zSeriesPreviewInput.shape.repeat_count;
export const purposeLimit = zReserve.shape.purpose.maxLength ?? undefined;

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
