import type { Row } from "@bod/core";

export function periodTime(slot: Row) {
  return {
    position: Number(slot.position),
    from: String(slot.start_time).slice(0, 5),
    to: String(slot.end_time).slice(0, 5),
  };
}
