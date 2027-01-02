import { type FrontendModule, modulePage } from "@bod/core";

import { EventReservationImpact } from "./booking/components/EventReservationImpact";
import { RoomBooking } from "./booking/components/RoomBooking";
import { definition } from "./module";
import "./styles.css";
export default {
  ...definition,
  extensionVersion: 1,
  extensions: {
    "rooms.booking": RoomBooking,
    "calendar.reservation-impact": EventReservationImpact,
  },
  pages: [
    modulePage(
      definition,
      async () => (await import("./workspace/views/ReservationsView")).ReservationsView,
    ),
  ],
} satisfies FrontendModule;
