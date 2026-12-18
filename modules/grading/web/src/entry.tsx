import type { FrontendModule } from "@bod/core";

import { AttemptGradeLinks } from "./assignment-links/components/AttemptGradeLinks";
import { GradeReferenceChoice } from "./connections/components/GradeReferenceChoice";
import { GradeReferencePreview } from "./connections/components/GradeReferencePreview";
import { definition } from "./module";
import "./styles.css";
import { GradingView } from "./workspace/views/GradingView";
export default {
  ...definition,
  extensions: {
    "records.source-choice.student_grades": GradeReferenceChoice,
    "records.preview.student_grades": GradeReferencePreview,
    "records.link.student_grades": (id: string) => `/app/grading?grade=${encodeURIComponent(id)}`,
    "assignments.attempt-grading": AttemptGradeLinks,
  },
  pages: [{ path: "/app/grading", component: GradingView }],
} satisfies FrontendModule;
