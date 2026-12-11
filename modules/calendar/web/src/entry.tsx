import type { FrontendModule } from "@bod/core";

import { definition } from "./module";
import { AgendaView } from "./views/AgendaView";
export default {
  ...definition,
  pages: [{ path: "/app/calendar", component: AgendaView }],
} satisfies FrontendModule;
