import type { FrontendModule } from "@bod/core";

import { ExcuseReferenceChoice } from "./excuses/components/ExcuseReferenceChoice";
import { ExcuseRequestLoading } from "./excuses/components/ExcuseRequestRow";
import { ScheduledLessonDetail } from "./journal/components/ScheduledLessonDetail";
import { definition } from "./module";
import "./styles.css";
import { RoleHelp } from "./workspace/components/RoleHelp";
import { ClassbookView } from "./workspace/views/ClassbookView";

export default {
  ...definition,
  pages: [{ path: "/app/classbook", component: ClassbookView }],
  extensions: {
    "records.source-choice.absence_excuse_requests": ExcuseReferenceChoice,
    "records.link.absence_excuse_requests": (id: string, role?: string) =>
      `/app/classbook?view=${role === "student" || role === "parent" ? "excuses" : "decide"}&request=${encodeURIComponent(id)}`,
    "classbook.excuse-placeholder": ExcuseRequestLoading,
    "timetable.lesson-detail": ScheduledLessonDetail,
    "access.role-help": RoleHelp,
  },
} satisfies FrontendModule;
