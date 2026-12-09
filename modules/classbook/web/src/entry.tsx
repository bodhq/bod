import type { FrontendModule } from "@bod/core";

import { ExcuseRequestLoading } from "./excuses/components/ExcuseRequestRow";
import { ScheduledLessonDetail } from "./journal/ScheduledLessonDetail";
import { definition } from "./module";
import "./styles.css";
import { RoleHelp } from "./workspace/RoleHelp";
import { ClassbookView } from "./workspace/views/ClassbookView";

export default {
  ...definition,
  pages: [{ path: "/app/classbook", component: ClassbookView }],
  extensions: {
    "classbook.excuse-placeholder": ExcuseRequestLoading,
    "timetable.lesson-detail": ScheduledLessonDetail,
    "access.role-help": RoleHelp,
  },
} satisfies FrontendModule;
