import type { FrontendModule } from "@bod/core";

import { definition } from "./module";
import "./styles.css";
import { RoomsView } from "./workspace/views/RoomsView";

export default {
  ...definition,
  pages: [{ path: "/app/rooms", component: RoomsView }],
} satisfies FrontendModule;
