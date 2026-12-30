import { type FrontendModule, modulePage } from "@bod/core";

import { AssignmentGradeDetail } from "./assignment-links/components/AssignmentGradeDetail";
import { AttemptGradeLinks } from "./assignment-links/components/AttemptGradeLinks";
import { GradeReferenceChoice } from "./connections/components/GradeReferenceChoice";
import { GradeReferencePreview } from "./connections/components/GradeReferencePreview";
import { definition } from "./module";
import "./styles.css";
export default {
  ...definition,
  extensionVersion: 1,
  extensions: {
    "records.source-choice.student_grades": GradeReferenceChoice,
    "records.preview.student_grades": GradeReferencePreview,
    "records.link.student_grades": (id: string) => `/app/grading?grade=${encodeURIComponent(id)}`,
    "assignments.grade-detail": AssignmentGradeDetail,
    "assignments.attempt-grading": AttemptGradeLinks,
  },
  pages: [
    modulePage(definition, async () => (await import("./workspace/views/GradingView")).GradingView),
  ],
} satisfies FrontendModule;
