import { i18n, type ModuleDefinition } from "@bod/core";
import { CalendarCheck } from "lucide-react";

import "./i18n";
import { ReservationsLoadingView } from "./workspace/views/ReservationsLoadingView";

export const definition: ModuleDefinition = {
  id: "reservations",
  loading: ReservationsLoadingView,
  navigation: {
    sections: (can) => [
      { title: i18n.t("reservations:chooseResource"), query: { bookingView: "resources" } },
      {
        title: i18n.t(
          can("reservations.manage")
            ? "reservations:allReservations"
            : "reservations:myReservations",
        ),
        query: { bookingView: "mine" },
      },
      { title: i18n.t("reservations:booking.series"), query: { bookingView: "series" } },
    ],
    get title() {
      return i18n.t("reservations:pageTitle");
    },
    href: "/app/reservations",
    icon: CalendarCheck,
  },
  resources: [],
  workflows: [],
  canAccess: (can) => ["reservations.use", "reservations.manage"].some(can),
};
