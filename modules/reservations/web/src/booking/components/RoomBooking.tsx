import type { RoomBookingProps } from "@bod/rooms";

import { Button, ErrorState, toast, usePermissions, useTranslation } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { bookingQueries } from "../api";
import { BookingEditor } from "./BookingEditor";

export function RoomBooking({
  available,
  showUnavailableReason,
  interval,
  onSaved,
  children,
}: RoomBookingProps) {
  const { t } = useTranslation("reservations");
  const allowed = usePermissions()("reservations.use");
  const [resource, select] = useState("");
  const resources = useQuery({
    ...bookingQueries.resources(),
    enabled: allowed && available && !!interval,
  });
  if (!allowed || !interval) return children();
  if (resource)
    return (
      <BookingEditor
        initialResource={resource}
        initialInterval={interval}
        onClose={() => select("")}
        onSaved={() => {
          select("");
          toast.success(t("booking.booked"));
          onSaved();
        }}
      />
    );
  if (!available) return children();
  if (resources.isError)
    return (
      <>
        <ErrorState
          title={t("booking.loadRooms")}
          error={resources.error}
          onRetry={resources.refetch}
        />
        {children()}
      </>
    );
  const rooms = resources.data?.filter((item) => item.kind === "room" && item.is_active);
  return children((roomId) => {
    const options = rooms?.filter((item) => item.room_id === roomId);
    if (showUnavailableReason && resources.isSuccess && !options?.length)
      return <p>{t("booking.roomNotListed")}</p>;
    return options?.map((item) => (
      <Button key={item.id} onClick={() => select(item.id)}>
        {options.length === 1 ? t("newReservation") : t("booking.bookRoom", { name: item.name })}
      </Button>
    ));
  });
}
