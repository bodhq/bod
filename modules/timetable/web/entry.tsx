import type { FrontendModule } from "@bod/core";

import { LessonDetailProvider } from "./components/LessonDetailContext";
import { definition } from "./module";
import "./styles.css";
import { TimetableView } from "./views/TimetableView";

export default {
  ...definition,
  pages: [{ path: "/app/timetable", component: TimetableView }],
  provider: LessonDetailProvider,
} satisfies FrontendModule;
