import type { RoomImpactPreview, RoomImpactRequest } from "@bod/api-client";
import type { ApiError } from "@bod/core";

import { addDays, localInstant, schoolInstant, today } from "@bod/core";
import { useState } from "react";

import { useRoomImpact } from "../api";

export type ImpactConfirmation = Pick<
  RoomImpactPreview,
  "starts_at" | "ends_at" | "preview_revision"
>;

type Period = Pick<RoomImpactRequest, "starts_at" | "ends_at">;

function validPeriod(start: unknown, end: unknown): Period | null {
  if (typeof start !== "string" || typeof end !== "string") return null;
  const duration = Date.parse(end) - Date.parse(start);
  return duration > 0 && duration <= 366 * 86400000 && Date.parse(end) > Date.now()
    ? { starts_at: start, ends_at: end }
    : null;
}

function selectedPeriod(range: { from: string; to: string }) {
  try {
    return validPeriod(schoolInstant(range.from), schoolInstant(range.to));
  } catch {
    return null;
  }
}

export function useRoomImpactReview(
  roomId: string,
  changes: RoomImpactRequest["changes"],
  error: ApiError | null,
  clearError: () => void,
) {
  const [range, setRange] = useState(() => ({
    from: `${today()}T00:00`,
    to: `${addDays(today(), 30)}T23:59`,
  }));
  // casovy rozsah z API muze mit vetsi presnost nez vyber po minutach
  const [serverPeriod, setServerPeriod] = useState<Period | null>(null);
  const period = serverPeriod ?? selectedPeriod(range);
  const query = useRoomImpact(roomId, period ? { ...period, changes } : null);
  const incomplete = error?.reason === "room_impact_incomplete";
  const stale = error?.reason === "room_impact_stale" || error?.reason === "room_impact_required";
  const suggested = incomplete
    ? validPeriod(error.context?.starts_at, error.context?.ends_at)
    : null;
  const preview =
    period && query.isSuccess && query.fetchStatus === "idle" && !stale && !incomplete
      ? query.data
      : null;

  function changeRange(value: typeof range) {
    clearError();
    setServerPeriod(null);
    setRange(value);
  }

  function refresh() {
    clearError();
    if (suggested) {
      setServerPeriod(suggested);
      setRange({ from: localInstant(suggested.starts_at), to: localInstant(suggested.ends_at) });
      if (period?.starts_at !== suggested.starts_at || period.ends_at !== suggested.ends_at) return;
    }
    void query.refetch();
  }

  return {
    query,
    range,
    valid: !!period,
    preview,
    changeRange,
    refresh,
    incomplete,
    stale,
    suggested,
  };
}
