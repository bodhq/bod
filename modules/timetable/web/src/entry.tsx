import type { FrontendModule } from "@bod/core";

import { definition } from "./module";
import { LessonChoice } from "./schedule/components/LessonChoice";
import { LessonDetailProvider } from "./schedule/components/LessonDetailContext";
import "./styles.css";
import { EnrollmentTeachingImpact } from "./substitution/calendar/components/EnrollmentTeachingImpact";
import { EventTeachingImpact } from "./substitution/calendar/components/EventTeachingImpact";
import { TimetableView } from "./workspace/views/TimetableView";

export default {
  ...definition,
  extensions: {
    "records.lesson-choice": LessonChoice,
    "calendar.teaching-impact": EventTeachingImpact,
    "school.enrollment-impact.timetable": EnrollmentTeachingImpact,
  },
  pages: [{ path: "/app/timetable", component: TimetableView }],
  provider: LessonDetailProvider,
} satisfies FrontendModule;
