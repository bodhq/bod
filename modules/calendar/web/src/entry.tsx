import type { FrontendModule } from "@bod/core";

import { EnrollmentCalendarImpact } from "./enrollment/components/EnrollmentCalendarImpact";
import { definition } from "./module";
import "./styles.css";
import { CalendarView } from "./workspace/views/CalendarView";
export default {
  ...definition,
  extensions: { "school.enrollment-impact.calendar": EnrollmentCalendarImpact },
  pages: [{ path: "/app/calendar", component: CalendarView }],
} satisfies FrontendModule;
