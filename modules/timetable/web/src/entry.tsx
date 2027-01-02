import type { ReactNode } from "react";

import { type FrontendModule, modulePage } from "@bod/core";

import { definition } from "./module";
import { LessonChoice } from "./schedule/components/LessonChoice";
import { LessonDetailProvider } from "./schedule/components/LessonDetailContext";
import { useScheduleIntent } from "./schedule/hooks/useScheduleIntent";
import "./styles.css";
import { EnrollmentTeachingImpact } from "./substitution/calendar/components/EnrollmentTeachingImpact";
import { EventMovePreview } from "./substitution/calendar/components/EventMovePreview";
import { EventTeachingImpact } from "./substitution/calendar/components/EventTeachingImpact";

function TimetableProvider({ children }: { children: ReactNode }) {
  useScheduleIntent();
  return <LessonDetailProvider>{children}</LessonDetailProvider>;
}

export default {
  ...definition,
  extensionVersion: 1,
  extensions: {
    "access.audit-titles": {
      "timetable.read_grant_created": { namespace: "timetable", key: "access.createdEvent" },
      "timetable.read_grant_revoked": { namespace: "timetable", key: "access.revokedEvent" },
    },
    "records.lesson-choice": LessonChoice,
    "calendar.move-preview": EventMovePreview,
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
