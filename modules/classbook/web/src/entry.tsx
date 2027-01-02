import { type FrontendModule, modulePage } from "@bod/core";

import { ExcuseReferenceChoice } from "./excuses/components/ExcuseReferenceChoice";
import { ExcuseRequestLoading } from "./excuses/components/ExcuseRequestRow";
import { ScheduledLessonDetail } from "./journal/components/ScheduledLessonDetail";
import { definition } from "./module";
import "./styles.css";
import { RoleHelp } from "./workspace/components/RoleHelp";

export default {
  ...definition,
  pages: [
    modulePage(
      definition,
      async () => (await import("./workspace/views/ClassbookView")).ClassbookView,
    ),
  ],
  extensionVersion: 1,
  extensions: {
    "records.source-choice.absence_excuse_requests": ExcuseReferenceChoice,
    "records.link.absence_excuse_requests": (id: string, role?: string | null) =>
      `/app/classbook?view=${role === "student" || role === "parent" ? "excuses" : "decide"}&request=${encodeURIComponent(id)}`,
    "classbook.excuse-placeholder": ExcuseRequestLoading,
    "timetable.lesson-detail": ScheduledLessonDetail,
    "access.correction-events": {
      classbook_entries: [
        "classbook.corrected",
        "classbook.actual_lesson_linked",
        "classbook.extra_lesson_linked",
      ],
    },
    "access.role-help": RoleHelp,
  },
} satisfies FrontendModule;
