import { type FrontendModule, modulePage } from "@bod/core";

import { ActivityReferenceChoice } from "./connections/components/ActivityReferenceChoice";
import { AssignmentReferenceChoice } from "./connections/components/AssignmentReferenceChoice";
import { EnrollmentAssignmentImpact } from "./enrollment/components/EnrollmentAssignmentImpact";
import { definition } from "./module";
import "./styles.css";
export default {
  ...definition,
  extensionVersion: 1,
  extensions: {
    "records.source-choice.activity_versions": ActivityReferenceChoice,
    "records.link.activity_versions": (id: string) =>
      `/app/assignments?assignmentArea=quizzes&activity=${encodeURIComponent(id)}`,
    "records.source-choice.school_assignments": AssignmentReferenceChoice,
    "records.link.school_assignments": (id: string) =>
      `/app/assignments?assignment=${encodeURIComponent(id)}`,
    "school.enrollment-impact.assignments": EnrollmentAssignmentImpact,
  },
  pages: [
    modulePage(
      definition,
      async () => (await import("./workspace/views/AssignmentsView")).AssignmentsView,
    ),
  ],
} satisfies FrontendModule;
