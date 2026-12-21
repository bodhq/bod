import type { ReactNode } from "react";

import { type FrontendModule, modulePage } from "@bod/core";

import { definition } from "./module";
import { LessonChoice } from "./schedule/components/LessonChoice";
import { LessonDetailProvider } from "./schedule/components/LessonDetailContext";
import { useScheduleIntent } from "./schedule/hooks/useScheduleIntent";
import "./styles.css";
import { EnrollmentTeachingImpact } from "./substitution/calendar/components/EnrollmentTeachingImpact";
import { EventTeachingImpact } from "./substitution/calendar/components/EventTeachingImpact";

function TimetableProvider({ children }: { children: ReactNode }) {
  useScheduleIntent();
  return <LessonDetailProvider>{children}</LessonDetailProvider>;
}

export default {
  ...definition,
  extensionVersion: 1,
  extensions: {
    "records.lesson-choice": LessonChoice,
    "calendar.teaching-impact": EventTeachingImpact,
    "school.enrollment-impact.timetable": EnrollmentTeachingImpact,
  },
  pages: [
    modulePage(
      definition,
      async () => (await import("./workspace/views/TimetableView")).TimetableView,
    ),
  ],
  provider: TimetableProvider,
} satisfies FrontendModule;
