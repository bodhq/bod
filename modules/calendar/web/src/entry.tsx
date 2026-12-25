import { type FrontendModule, modulePage } from "@bod/core";

import { EnrollmentCalendarImpact } from "./enrollment/components/EnrollmentCalendarImpact";
import { definition } from "./module";
import "./styles.css";
export default {
  ...definition,
  extensionVersion: 1,
  extensions: { "school.enrollment-impact.calendar": EnrollmentCalendarImpact },
  pages: [
    modulePage(
      definition,
      async () => (await import("./workspace/views/CalendarView")).CalendarView,
    ),
  ],
} satisfies FrontendModule;
