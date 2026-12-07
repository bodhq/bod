import type { FrontendModule } from "@bod/core";

import { ExcuseRequestLoading } from "./components/ExcuseRequestRow";
import { RoleHelp } from "./components/RoleHelp";
import { ScheduledLessonDetail } from "./components/ScheduledLessonDetail";
import { definition } from "./module";
import "./styles.css";
import { ClassbookView } from "./views/ClassbookView";

export default {
  ...definition,
  pages: [{ path: "/app/classbook", component: ClassbookView }],
  extensions: {
    "classbook.excuse-placeholder": ExcuseRequestLoading,
    "timetable.lesson-detail": ScheduledLessonDetail,
    "access.role-help": RoleHelp,
  },
} satisfies FrontendModule;
