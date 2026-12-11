import type { FrontendModule } from "@bod/core";

import { definition } from "./module";
import { GradingWorkspace } from "./views/GradingWorkspace";
export default {
  ...definition,
  pages: [{ path: "/app/grading", component: GradingWorkspace }],
} satisfies FrontendModule;
