import type { AvailabilityRead } from "@bod/api-client";

import { Badge, DetailList, Stack, useTranslation } from "@bod/core";

import { reservationReasonKeys } from "../model";

export function AvailabilitySummary({ value, room }: { value: AvailabilityRead; room: boolean }) {
  const { t } = useTranslation("reservations");
  return (
    <Stack>
      <div role="status">
        <Badge
          kind="status"
          tone={value.available ? (value.verified ? "success" : "warning") : "danger"}
        >
          {value.available && !value.verified
            ? t("unverified")
            : room
              ? t(value.available ? "booking.roomFree" : "booking.roomBusy")
              : t(value.available ? "booking.available" : "booking.unavailable")}
        </Badge>
      </div>
      {!room && (
        <DetailList
          layout="columns"
          items={[
            { key: "requested", label: t("quantity"), value: value.requested_quantity },
            {
              key: "available",
              label: t("booking.availableQuantity"),
              value: value.available_quantity,
            },
          ]}
        />
      )}
      {!value.available && !value.verified && <p>{t("unverified")}</p>}
      {value.reasons.length > 0 && (
        <ul>
          {[...new Set(value.reasons)].map((reason) => (
            <li key={reason}>
              {t(
                reservationReasonKeys[reason as keyof typeof reservationReasonKeys] ??
                  "booking.reasonOther",
              )}
            </li>
          ))}
        </ul>
      )}
    </Stack>
  );
}
