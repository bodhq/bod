import type { ModuleDefinition } from "@/core/modules/contracts";

import { BookOpen } from "lucide-react";

import { ScheduledLessonDetail } from "./components/ScheduledLessonDetail";
import { classbookBreadcrumbs, classbookViews } from "./navigation";
import { resources, workflows } from "./resources";

export const definition: ModuleDefinition = {
  id: "classbook",
  navigation: {
    title: "Třídnice",
    personalTitle: "Docházka",
    href: "/app/classbook",
    icon: BookOpen,
  },
  resources,
  workflows,
  breadcrumbs: classbookBreadcrumbs,
  canAccess: (can, role) => classbookViews(can, role).length > 0,
  lessonDetail: ScheduledLessonDetail,
};
