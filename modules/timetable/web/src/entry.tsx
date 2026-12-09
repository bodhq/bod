import type { FrontendModule } from "@bod/core";

import { definition } from "./module";
import { LessonDetailProvider } from "./schedule/components/LessonDetailContext";
import "./styles.css";
import { TimetableView } from "./workspace/views/TimetableView";

export default {
  ...definition,
  pages: [{ path: "/app/timetable", component: TimetableView }],
  provider: LessonDetailProvider,
} satisfies FrontendModule;
