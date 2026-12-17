import type { AvailabilityRead } from "@bod/api-client";

import { DetailList, useTranslation, ValueText } from "@bod/core";

import { reservationReasonKeys } from "../model";

export function AvailabilitySummary({ value, room }: { value: AvailabilityRead; room: boolean }) {
  const { t } = useTranslation("reservations");
  return (
    <div className="ui-stack">
      <ValueText tone={value.available ? (value.verified ? "success" : "warning") : "danger"}>
        {room
          ? t(value.available ? "booking.roomFree" : "booking.roomBusy")
          : t(value.available ? "booking.available" : "booking.unavailable")}
      </ValueText>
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
      {!value.verified && <p>{t("unverified")}</p>}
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
    </div>
  );
}
