import type { FrontendModule } from "@bod/core";

import { EventReservationImpact } from "./booking/components/EventReservationImpact";
import { RoomBooking } from "./booking/components/RoomBooking";
import { definition } from "./module";
import "./styles.css";
import { ReservationsView } from "./workspace/views/ReservationsView";
export default {
  ...definition,
  extensions: {
    "rooms.booking": RoomBooking,
    "calendar.reservation-impact": EventReservationImpact,
  },
  pages: [{ path: "/app/reservations", component: ReservationsView }],
} satisfies FrontendModule;
